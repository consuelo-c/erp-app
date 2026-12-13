import { formatBalance } from '$lib/format';
import type { FeeSource, OrderPaymentConcept } from '$lib/orders';
import { IN_IDS_SQL } from '../query';
import type { OrderStatus } from './orders';

export const INSTALLMENT_CONCEPTS_SQL = `('INSTALLMENT', 'INSTALLMENT_REFUND')`;

export const NET_INSTALLMENTS_SQL = `coalesce((select sum(amount) from cash_movements
	where entity_type = 'ORDER' and entity_id = orders.id
	and concept in ${INSTALLMENT_CONCEPTS_SQL}), 0)`;

export const BALANCE_DUE_SQL = `order_total - ${NET_INSTALLMENTS_SQL}`;

const DEPOSIT_HELD_SQL = `coalesce((select sum(amount) from cash_movements
	where entity_type = 'ORDER' and entity_id = orders.id
	and concept in ('SECURITY_DEPOSIT', 'DEPOSIT_REFUND')), 0)`;

const DEPOSIT_RECEIVED_SQL = `coalesce((select sum(amount) from cash_movements
	where entity_type = 'ORDER' and entity_id = orders.id and concept = 'SECURITY_DEPOSIT'), 0)`;

export const DAMAGE_CHARGED_SQL = `coalesce((select sum(amount) from cash_movements
	where entity_type = 'ORDER' and entity_id = orders.id and concept = 'DAMAGE_CHARGE'), 0)`;

export type MoneyFigures = {
	orderTotal: number;
	netInstallments: number;
	depositAgreed: number;
	depositHeld: number;
	depositReceived: number;
	damageCharged: number;
	status: OrderStatus;
	receivableId: number | null;
	hasIncident: boolean;
};

const MONEY_FIGURES_SQL = `select order_total as orderTotal, ${NET_INSTALLMENTS_SQL} as netInstallments,
	deposit_amount as depositAgreed, ${DEPOSIT_HELD_SQL} as depositHeld,
	${DEPOSIT_RECEIVED_SQL} as depositReceived,
	${DAMAGE_CHARGED_SQL} as damageCharged, status, receivable_id as receivableId,
	has_incident as hasIncident, id as orderId
	from orders where id ${IN_IDS_SQL}`;

type FiguresRow = Omit<MoneyFigures, 'hasIncident'> & { hasIncident: number; orderId: number };

function toFigures(row: FiguresRow): MoneyFigures {
	return {
		orderTotal: row.orderTotal,
		netInstallments: row.netInstallments,
		depositAgreed: row.depositAgreed,
		depositHeld: row.depositHeld,
		depositReceived: row.depositReceived,
		damageCharged: row.damageCharged,
		status: row.status,
		receivableId: row.receivableId,
		hasIncident: 1 === row.hasIncident
	};
}

export async function readMoneyFigures(
	db: D1Database,
	orderId: number
): Promise<MoneyFigures | null> {
	return (await readMoneyFiguresOf(db, [orderId])).get(orderId) ?? null;
}

export async function readMoneyFiguresOf(
	db: D1Database,
	orderIds: number[]
): Promise<Map<number, MoneyFigures>> {
	const { results } = await db
		.prepare(MONEY_FIGURES_SQL)
		.bind(JSON.stringify(orderIds))
		.all<FiguresRow>();
	return new Map(results.map((row) => [row.orderId, toFigures(row)]));
}

type Figure = 'netInstallments' | 'depositHeld' | 'depositReceived' | 'damageCharged';

const FIGURES_OF_CONCEPT: Partial<Record<OrderPaymentConcept, readonly Figure[]>> = {
	INSTALLMENT: ['netInstallments'],
	INSTALLMENT_REFUND: ['netInstallments'],
	SECURITY_DEPOSIT: ['depositHeld', 'depositReceived'],
	DEPOSIT_REFUND: ['depositHeld'],
	DAMAGE_CHARGE: ['damageCharged']
};

export function withoutMovement(
	figures: MoneyFigures,
	movement: { concept: OrderPaymentConcept; amount: number }
): MoneyFigures {
	const without = { ...figures };
	for (const figure of FIGURES_OF_CONCEPT[movement.concept] ?? []) {
		without[figure] -= movement.amount;
	}
	return without;
}

export async function readMoneyStatement(
	db: D1Database,
	orderId: number
): Promise<MoneyStatement | null> {
	const figures = await readMoneyFigures(db, orderId);
	return null === figures ? null : buildMoneyStatement(figures);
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

export type MoneyRow = {
	kind: MoneyRowKind;
	label: string;
	amount: number | null;
	isStrong: boolean;
};

export type MoneySource = { cap: number; message: string };

export type ConceptMoney = {
	pending: number;
	limit: number | null;
	overLimitMessage: string | null;
	refusal: string | null;
};

export type LimitedConceptMoney = ConceptMoney & { limit: number; overLimitMessage: string };

export type RetainingConceptMoney<Source extends Exclude<FeeSource, 'NEW'>> = ConceptMoney & {
	sources: Record<Source, MoneySource>;
};

type StatementConcepts = Record<
	Exclude<OrderPaymentConcept, 'CANCELLATION_FEE' | 'DAMAGE_CHARGE' | 'DEPOSIT_REFUND'>,
	ConceptMoney
> & {
	DEPOSIT_REFUND: LimitedConceptMoney;
	CANCELLATION_FEE: RetainingConceptMoney<'INSTALLMENTS' | 'DEPOSIT'>;
	DAMAGE_CHARGE: RetainingConceptMoney<'DEPOSIT'>;
};

export type MoneyStatement = {
	rows: MoneyRow[];
	concepts: StatementConcepts;
	toCollect: number;
	depositToReturn: number;
};

export function billedPaymentMessage(receivableId: number): string {
	return `El pago va en la cuenta de cobro Nº ${receivableId}.`;
}

/**
 * The one rule for an order joining a cuenta de cobro: not cancelled and in no cuenta yet. The SQL
 * and the function say the same thing; `receivables.ts` (the eligible list, `canJoin`) and
 * `issueRefusal` all read them, so an order offered on the list can always be billed.
 */
export const BILLABLE_ORDER_SQL = `(status <> 'CANCELLED' and receivable_id is null)`;

export function isBillable(order: { status: OrderStatus; receivableId: number | null }): boolean {
	return 'CANCELLED' !== order.status && null === order.receivableId;
}

export function issueRefusal(order: {
	status: OrderStatus;
	receivableId: number | null;
}): string | null {
	if (null !== order.receivableId) {
		return `Este pedido ya está en la cuenta de cobro Nº ${order.receivableId}.`;
	}
	return isBillable(order) ? null : 'Un pedido cancelado no va en una cuenta de cobro.';
}

const NO_LIMIT = { limit: null, overLimitMessage: null } as const;

function row(kind: MoneyRowKind, label: string, amount: number | null): MoneyRow {
	return { kind, label, amount, isStrong: false };
}

function strongRow(kind: MoneyRowKind, label: string, amount: number): MoneyRow {
	return { kind, label, amount, isStrong: true };
}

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

function limited(pending: number, limit: number, overLimitMessage: string): LimitedConceptMoney {
	return { pending, limit, overLimitMessage, refusal: null };
}

function movingConcepts(
	figures: MoneyFigures,
	balance: number
): Omit<StatementConcepts, 'CANCELLATION_FEE' | 'DAMAGE_CHARGE'> {
	const { netInstallments: paid, depositHeld } = figures;
	const balanceMessage = `Supera el saldo del pedido (${formatBalance(balance)}).`;
	const depositPending = Math.max(0, figures.depositAgreed - figures.depositReceived);
	return {
		INSTALLMENT: {
			...limited(Math.max(0, balance), balance, balanceMessage),
			refusal: installmentRefusal(figures, balance)
		},
		SECURITY_DEPOSIT: { pending: depositPending, ...NO_LIMIT, refusal: null },
		INSTALLMENT_REFUND: limited(0, paid, `Devuelve más de lo pagado (${formatBalance(paid)}).`),
		DEPOSIT_REFUND: limited(
			depositHeld,
			depositHeld,
			`Devuelve más del depósito recibido (${formatBalance(depositHeld)}).`
		),
		CARRIER_PAYMENT: { pending: 0, ...NO_LIMIT, refusal: null }
	};
}

const NO_ACTIVE_INCIDENT_MESSAGE = 'El cobro por novedad necesita una novedad activa en el pedido.';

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

export function buildMoneyStatement(figures: MoneyFigures): MoneyStatement {
	const balance = figures.orderTotal - figures.netInstallments;
	const concepts = {
		...movingConcepts(figures, balance),
		...retainingConcepts(figures)
	};
	return {
		rows: rowsOf(figures, balance),
		concepts,
		toCollect: toCollectOf(figures, balance),
		depositToReturn: Math.max(0, figures.depositHeld)
	};
}

function toCollectOf(figures: MoneyFigures, balance: number): number {
	if (null !== figures.receivableId || 'CANCELLED' === figures.status) {
		return 0;
	}
	return Math.max(0, balance) + Math.max(0, figures.depositAgreed - figures.depositReceived);
}
