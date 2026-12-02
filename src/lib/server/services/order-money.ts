// An order's money, read in SQL: the fragments the reads that select over `orders` use. The concept
// list of a client's installments is written here and nowhere else. And the money statement built
// from them, the only reading of an order's money.

import { formatBalance } from '$lib/format';
import type { FeeSource, OrderPaymentConcept } from '$lib/orders';
import { findDepositHolder, type DepositHolder } from './cash-handovers';
import type { OrderStatus } from './orders';

/** A client's installments and their refunds: the cuenta de cobro's detail lists them by these too. */
export const INSTALLMENT_CONCEPTS_SQL = `('INSTALLMENT', 'INSTALLMENT_REFUND')`;

/** Over `orders` in the caller's query: its installments net of their refunds. */
export const NET_INSTALLMENTS_SQL = `coalesce((select sum(amount) from cash_movements
	where entity_type = 'ORDER' and entity_id = orders.id
	and concept in ${INSTALLMENT_CONCEPTS_SQL}), 0)`;

/** What the client still owes: the total less its installments and their refunds. */
export const BALANCE_DUE_SQL = `order_total - ${NET_INSTALLMENTS_SQL}`;

/** What the client left as a guarantee and hasn't been given back: held, never income. */
const DEPOSIT_HELD_SQL = `coalesce((select sum(amount) from cash_movements
	where entity_type = 'ORDER' and entity_id = orders.id
	and concept in ('SECURITY_DEPOSIT', 'DEPOSIT_REFUND')), 0)`;

/**
 * «Cobrado por novedades»: the damage charges' net, offsets included. Apart from the rental's money:
 * never in Pagado, Saldo or what the client is owed. A charge kept from the deposit already lowered
 * the deposit held through its paired refund.
 */
export const DAMAGE_CHARGED_SQL = `coalesce((select sum(amount) from cash_movements
	where entity_type = 'ORDER' and entity_id = orders.id and concept = 'DAMAGE_CHARGE'), 0)`;

/** What the statement is built from: one order's money, read at once. */
export type MoneyFigures = {
	orderTotal: number;
	netInstallments: number;
	depositAgreed: number;
	depositHeld: number;
	damageCharged: number;
	status: OrderStatus;
	receivableId: number | null;
	hasIncident: boolean;
	/** Whose pocket its cash deposit is in: only its holder gives it back in cash. */
	depositHolder: DepositHolder;
};

/** Over the order's id: its money figures, a row per order. */
const MONEY_FIGURES_SQL = `select order_total as orderTotal, ${NET_INSTALLMENTS_SQL} as netInstallments,
	deposit_amount as depositAgreed, ${DEPOSIT_HELD_SQL} as depositHeld,
	${DAMAGE_CHARGED_SQL} as damageCharged, status, receivable_id as receivableId,
	has_incident as hasIncident
	from orders where id = ?`;

/** One order's money figures, null for a missing order. */
export async function readMoneyFigures(
	db: D1Database,
	orderId: number
): Promise<MoneyFigures | null> {
	const [row, depositHolder] = await Promise.all([
		db
			.prepare(MONEY_FIGURES_SQL)
			.bind(orderId)
			.first<Omit<MoneyFigures, 'hasIncident' | 'depositHolder'> & { hasIncident: number }>(),
		findDepositHolder(db, orderId)
	]);
	return null === row ? null : { ...row, hasIncident: 1 === row.hasIncident, depositHolder };
}

/** The order's money statement, the only reading of its money; null for a missing order. */
export async function readMoneyStatement(
	db: D1Database,
	orderId: number,
	refunder: DepositRefunder | null
): Promise<MoneyStatement | null> {
	const figures = await readMoneyFigures(db, orderId);
	return null === figures ? null : buildMoneyStatement(figures, refunder);
}

export type MoneyRowKind =
	| 'total'
	| 'paid'
	| 'balance'
	| 'owedToClient'
	| 'receivable'
	| 'damageCharged'
	| 'depositAgreed'
	| 'depositReceived';

/** One line of the statement: `kind` styles it, or picks it for a one-line summary. */
export type MoneyRow = {
	kind: MoneyRowKind;
	label: string;
	/** Null is a row with no amount: the cuenta de cobro's. */
	amount: number | null;
	isStrong: boolean;
};

/** What a retaining concept may keep from one side, and the refusal over it. */
export type MoneySource = { cap: number; message: string };

/** What the statement says about recording one concept on the order. Roles stay out of it. */
export type ConceptMoney = {
	/** Valor's starting value. */
	pending: number;
	/** Going over it only warns; null with no limit. */
	limit: number | null;
	overLimitMessage: string | null;
	/** Why the order refuses the concept, or null. */
	refusal: string | null;
};

/** A concept kept from what the order holds: each side capped, over a cap refused, not warned. */
export type RetainingConceptMoney<Source extends Exclude<FeeSource, 'NEW'>> = ConceptMoney & {
	sources: Record<Source, MoneySource>;
};

/** The deposit's refund: in cash, only from whoever holds it. */
export type DepositRefundMoney = ConceptMoney & {
	/** Why the reader can't give the deposit back in cash, or null: by transfer stays open. */
	cashRefusal: string | null;
};

/**
 * Who reads the statement, for the deposit's cash refund: their employee, and whether they're the
 * drawer (the manager or admin). Null for the client.
 */
export type DepositRefunder = { employeeId: number | null; isDrawer: boolean };

type StatementConcepts = Record<
	Exclude<OrderPaymentConcept, 'CANCELLATION_FEE' | 'DAMAGE_CHARGE' | 'DEPOSIT_REFUND'>,
	ConceptMoney
> & {
	DEPOSIT_REFUND: DepositRefundMoney;
	CANCELLATION_FEE: RetainingConceptMoney<'INSTALLMENTS' | 'DEPOSIT'>;
	DAMAGE_CHARGE: RetainingConceptMoney<'DEPOSIT'>;
};

export type MoneyStatement = { rows: MoneyRow[]; concepts: StatementConcepts };

/** A billed order's «Pago» goes on its cuenta de cobro. */
export function billedPaymentMessage(receivableId: number): string {
	return `El pago va en la cuenta de cobro Nº ${receivableId}.`;
}

const NO_LIMIT = { limit: null, overLimitMessage: null } as const;

function row(kind: MoneyRowKind, label: string, amount: number | null): MoneyRow {
	return { kind, label, amount, isStrong: false };
}

function strongRow(kind: MoneyRowKind, label: string, amount: number): MoneyRow {
	return { kind, label, amount, isStrong: true };
}

// Between Pagado and the deposit: what the order owes or is owed, its cuenta and its charges.
function standingRows(figures: MoneyFigures, balance: number): MoneyRow[] {
	const owedToClient = figures.netInstallments + figures.depositHeld;
	const candidates: [boolean, MoneyRow][] = [
		['CANCELLED' !== figures.status, strongRow('balance', 'Saldo', balance)],
		[
			'CANCELLED' === figures.status,
			strongRow('owedToClient', 'A favor del cliente', owedToClient)
		],
		[
			null !== figures.receivableId,
			row('receivable', `Cuenta de cobro Nº ${figures.receivableId}`, null)
		],
		[
			0 !== figures.damageCharged,
			row('damageCharged', 'Cobrado por novedades', figures.damageCharged)
		]
	];
	return candidates.filter(([isShown]) => isShown).map(([, shown]) => shown);
}

function rowsOf(figures: MoneyFigures, balance: number): MoneyRow[] {
	return [
		strongRow('total', 'Total', figures.orderTotal),
		row('paid', 'Pagado', figures.netInstallments),
		...standingRows(figures, balance),
		row('depositAgreed', 'Depósito acordado', figures.depositAgreed),
		row('depositReceived', 'Depósito recibido', figures.depositHeld)
	];
}

function installmentRefusal(figures: MoneyFigures, balance: number): string | null {
	if (null !== figures.receivableId) {
		return billedPaymentMessage(figures.receivableId);
	}
	return 0 < balance ? null : 'Este pedido ya está pagado.';
}

function limited(pending: number, limit: number, overLimitMessage: string): ConceptMoney {
	return { pending, limit, overLimitMessage, refusal: null };
}

/** Why `refunder` can't give the order's tracked cash deposit back in cash, or null when they can. */
function cashRefundRefusal(holder: DepositHolder, refunder: DepositRefunder | null): string | null {
	if (null === refunder || 'untracked' === holder.kind) {
		return null;
	}
	if ('drawer' === holder.kind) {
		return refunder.isDrawer
			? null
			: 'El depósito está en la caja: solo el Gerente o el Administrador lo devuelve en efectivo.';
	}
	return holder.employeeId === refunder.employeeId
		? null
		: `El depósito lo tiene ${holder.name}: solo esa persona lo devuelve en efectivo.`;
}

// The money in and out that's recorded as typed: each warns over its limit, if any.
function movingConcepts(
	figures: MoneyFigures,
	{ balance, refunder }: { balance: number; refunder: DepositRefunder | null }
): Omit<StatementConcepts, 'CANCELLATION_FEE' | 'DAMAGE_CHARGE'> {
	const { netInstallments: paid, depositHeld } = figures;
	const balanceMessage = `Supera el saldo del pedido (${formatBalance(balance)}).`;
	const depositPending = Math.max(0, figures.depositAgreed - depositHeld);
	return {
		INSTALLMENT: {
			...limited(Math.max(0, balance), balance, balanceMessage),
			refusal: installmentRefusal(figures, balance)
		},
		SECURITY_DEPOSIT: { pending: depositPending, ...NO_LIMIT, refusal: null },
		INSTALLMENT_REFUND: limited(0, paid, `Devuelve más de lo pagado (${formatBalance(paid)}).`),
		DEPOSIT_REFUND: {
			...limited(
				depositHeld,
				depositHeld,
				`Devuelve más del depósito recibido (${formatBalance(depositHeld)}).`
			),
			cashRefusal: cashRefundRefusal(figures.depositHolder, refunder)
		},
		CARRIER_PAYMENT: { pending: 0, ...NO_LIMIT, refusal: null }
	};
}

const NO_ACTIVE_INCIDENT_MESSAGE = 'El cobro por novedad necesita una novedad activa en el pedido.';

// The fee and the damage charge, which may keep money the order holds, up to each side's cap.
function retainingConcepts(
	figures: MoneyFigures
): Pick<StatementConcepts, 'CANCELLATION_FEE' | 'DAMAGE_CHARGE'> {
	const { netInstallments: paid, depositHeld } = figures;
	const heldMessage = `Supera el depósito recibido (${formatBalance(depositHeld)}).`;
	const feeRefusal = 'Solo un pedido cancelado tiene cargo por cancelación.';
	return {
		CANCELLATION_FEE: {
			pending: 0,
			...NO_LIMIT,
			refusal: 'CANCELLED' === figures.status ? null : feeRefusal,
			sources: {
				INSTALLMENTS: { cap: paid, message: `Supera lo pagado (${formatBalance(paid)}).` },
				DEPOSIT: { cap: depositHeld, message: heldMessage }
			}
		},
		DAMAGE_CHARGE: {
			pending: 0,
			...NO_LIMIT,
			refusal: figures.hasIncident ? null : NO_ACTIVE_INCIDENT_MESSAGE,
			sources: {
				DEPOSIT: { cap: depositHeld, message: `${heldMessage} Cobra el resto con «Dinero nuevo».` }
			}
		}
	};
}

/**
 * The order's money statement: its rows, and what each payment concept starts at, warns over and
 * refuses, the same for every reader but the deposit's cash refund, which only its holder gives.
 * A cancelled order owes nothing: it reads what the company holds for the client instead of Saldo.
 */
export function buildMoneyStatement(
	figures: MoneyFigures,
	refunder: DepositRefunder | null = null
): MoneyStatement {
	const balance = figures.orderTotal - figures.netInstallments;
	const concepts = {
		...movingConcepts(figures, { balance, refunder }),
		...retainingConcepts(figures)
	};
	return { rows: rowsOf(figures, balance), concepts };
}
