import { ROLE_REFUSED } from './allows';
import { formatBalance, formatPesos } from './format';
import type { OrderPaymentConcept } from './orders';
import { holdsAnyRole, POLICIES, type Role } from './roles';
import type { PaymentMethod } from './server/services/cash';
import type { MoneyStatement } from './server/services/order-money';
import type { OrderStatus } from './server/services/orders';

export type Collected = { installment: number; deposit: number };

export function splitCollected(amount: number, owed: Collected): Collected {
	const installment = Math.min(amount, owed.installment);
	return { installment, deposit: amount - installment };
}

export function collectedHint({ installment, deposit }: Collected): string | null {
	const parts = [
		0 < installment ? `Pago ${formatPesos(installment)}` : null,
		0 < deposit ? `Depósito ${formatPesos(deposit)}` : null
	].filter((part) => null !== part);
	return 0 === parts.length ? null : `Se registra: ${parts.join(' + ')}`;
}

export const PAYMENT_MODES = ['COLLECT', 'REFUND', 'CHARGE_INCIDENT', 'OTHER'] as const;

export type PaymentMode = (typeof PAYMENT_MODES)[number];

export const ON_THE_ROAD: readonly OrderStatus[] = [
	'OUT_FOR_DELIVERY',
	'DELIVERED',
	'OUT_FOR_PICKUP'
];

export const OFF_THE_ROAD_REFUSAL =
	'Se registra solo con el pedido en ruta de entrega, entregado o en ruta de recogida.';

const NOTHING_TO_COLLECT = 'No hay nada por cobrar.';

const DRIVER_METHODS: readonly PaymentMethod[] = ['CASH', 'TRANSFER'];
const OFFICE_METHODS: readonly PaymentMethod[] = ['CASH', 'TRANSFER', 'OTHER'];

export function billedPaymentMessage(receivableId: number): string {
	return `El pago va en la cuenta de cobro Nº ${receivableId}.`;
}

/** What `paymentOffer` reads of an order: its state and its money statement, nothing more. */
export type OrderPaymentTarget = {
	id: number;
	status: OrderStatus;
	receivableId: number | null;
	hasIncident: boolean;
	hasCarrier: boolean;
	money: MoneyStatement;
};

export function orderPaymentTarget(order: {
	id: number;
	status: OrderStatus;
	receivableId: number | null;
	hasIncident: boolean;
	money: MoneyStatement;
	delivery: { carrier: unknown };
	pickup: { carrier: unknown };
}): OrderPaymentTarget {
	return {
		id: order.id,
		status: order.status,
		receivableId: order.receivableId,
		hasIncident: order.hasIncident,
		hasCarrier: null !== order.delivery.carrier || null !== order.pickup.carrier,
		money: order.money
	};
}

/** Where a charge for a novedad comes from: the deposit in hand, or new money. */
export type ChargeSource = 'DEPOSIT' | 'NEW';

export type ModeOffer = {
	mode: PaymentMode;
	methods: readonly PaymentMethod[];
	/** The most the amount may be, null when the mode takes any (Otro concepto warns instead). */
	limit: number | null;
	limitMessage: string | null;
	isFutureDateAllowed: boolean;
	/** Cobrar: what the amount fills, balance first. */
	owed?: Collected;
	/** Cobrar novedad: the sources offered, and what the deposit in hand allows. */
	sources?: readonly ChargeSource[];
	retainCap?: number;
	/** Otro concepto: the concepts the actor may record. */
	concepts?: readonly OrderPaymentConcept[];
};

export type PaymentRefusal = {
	ok: false;
	message: string;
	/** A billed order: the cuenta de cobro whose payment the actor is linked to. */
	receivableLink: number | null;
};

export type PaymentOffer =
	| { ok: true; modes: ModeOffer[]; unavailable: Partial<Record<PaymentMode, string>> }
	| PaymentRefusal;

function refused(message: string, receivableLink: number | null = null): PaymentRefusal {
	return { ok: false, message, receivableLink };
}

type Actor = { roles: readonly Role[] };

function isOffice(actor: Actor): boolean {
	return holdsAnyRole(actor.roles, POLICIES.orders);
}

function otherConcepts(actor: Actor, target: OrderPaymentTarget): OrderPaymentConcept[] {
	const { concepts } = target.money;
	const canSell = holdsAnyRole(actor.roles, POLICIES.orders);
	const canPayOut = holdsAnyRole(actor.roles, POLICIES.paysOut);
	const offered: [boolean, OrderPaymentConcept][] = [
		[canSell && null === concepts.INSTALLMENT.refusal, 'INSTALLMENT'],
		[canSell && 0 < concepts.SECURITY_DEPOSIT.pending, 'SECURITY_DEPOSIT'],
		[canPayOut, 'INSTALLMENT_REFUND'],
		[canPayOut && target.hasCarrier, 'CARRIER_PAYMENT'],
		[canPayOut && 'CANCELLED' === target.status, 'CANCELLATION_FEE']
	];
	return offered.filter(([isOffered]) => isOffered).map(([, concept]) => concept);
}

type Base = Pick<ModeOffer, 'methods' | 'isFutureDateAllowed'>;

type Context = { actor: Actor; target: OrderPaymentTarget; base: Base; isDriver: boolean };

function collectMode({ target, base }: Context): ModeOffer[] {
	const { money } = target;
	const installment = money.concepts.INSTALLMENT.pending;
	return [
		{
			...base,
			mode: 'COLLECT',
			limit: money.toCollect,
			limitMessage: `Supera lo que hay por cobrar (${formatBalance(money.toCollect)}).`,
			owed: { installment, deposit: money.toCollect - installment }
		}
	];
}

function refundMode({ actor, target, base, isDriver }: Context): ModeOffer[] {
	const { money } = target;
	const canRefund = isDriver
		? 'OUT_FOR_PICKUP' === target.status
		: holdsAnyRole(actor.roles, POLICIES.refundsDeposits);
	if (!canRefund || money.depositToReturn <= 0) {
		return [];
	}
	return [
		{
			...base,
			mode: 'REFUND',
			limit: money.depositToReturn,
			limitMessage: money.concepts.DEPOSIT_REFUND.overLimitMessage
		}
	];
}

function chargeMode({ target, base }: Context): ModeOffer[] {
	const retainCap = target.money.concepts.DAMAGE_CHARGE.sources.DEPOSIT.cap;
	const sources: readonly ChargeSource[] = 0 < retainCap ? ['DEPOSIT', 'NEW'] : ['NEW'];
	return [
		{ ...base, mode: 'CHARGE_INCIDENT', limit: null, limitMessage: null, sources, retainCap }
	];
}

function otherMode({ actor, target, base, isDriver }: Context): ModeOffer[] {
	const concepts = isDriver ? [] : otherConcepts(actor, target);
	return 0 < concepts.length
		? [{ ...base, mode: 'OTHER', limit: null, limitMessage: null, concepts }]
		: [];
}

function modesOf(actor: Actor, target: OrderPaymentTarget): ModeOffer[] {
	const isDriver = !isOffice(actor);
	const base = {
		methods: isDriver ? DRIVER_METHODS : OFFICE_METHODS,
		isFutureDateAllowed: holdsAnyRole(actor.roles, POLICIES.postsFutureCash)
	};
	const context = { actor, target, base, isDriver };
	const canMove = !isDriver || ON_THE_ROAD.includes(target.status);
	return [
		...(canMove && 0 < target.money.toCollect ? collectMode(context) : []),
		...refundMode(context),
		...(canMove && target.hasIncident ? chargeMode(context) : []),
		...otherMode(context)
	];
}

function unavailableReason(actor: Actor, target: OrderPaymentTarget, mode: PaymentMode): string {
	const isDriver = !isOffice(actor);
	const isOffRoad = isDriver && !ON_THE_ROAD.includes(target.status);
	const reasons: Record<PaymentMode, string> = {
		COLLECT: isOffRoad ? OFF_THE_ROAD_REFUSAL : NOTHING_TO_COLLECT,
		REFUND:
			isDriver && 'OUT_FOR_PICKUP' !== target.status
				? 'Se registra solo con el pedido en ruta de recogida.'
				: 'No hay depósito por devolver.',
		CHARGE_INCIDENT: isOffRoad
			? OFF_THE_ROAD_REFUSAL
			: (target.money.concepts.DAMAGE_CHARGE.refusal ?? NOTHING_TO_COLLECT),
		OTHER: isDriver ? ROLE_REFUSED : 'Ese concepto no está disponible para este pedido.'
	};
	return reasons[mode];
}

function unavailableOf(actor: Actor, target: OrderPaymentTarget, modes: ModeOffer[]) {
	const missing = PAYMENT_MODES.filter((mode) => !modes.some((offered) => offered.mode === mode));
	return Object.fromEntries(missing.map((mode) => [mode, unavailableReason(actor, target, mode)]));
}

function noModeReason(actor: Actor, target: OrderPaymentTarget): string {
	if (!isOffice(actor) && !ON_THE_ROAD.includes(target.status)) {
		return OFF_THE_ROAD_REFUSAL;
	}
	return target.money.concepts.INSTALLMENT.refusal ?? NOTHING_TO_COLLECT;
}

/**
 * The one policy of an order's payments: what an actor may record on it in its state, or why not.
 * The checks run in order: the target's existence and the actor's role, then billed, then each
 * mode's state window.
 */
export function paymentOffer(actor: Actor, target: OrderPaymentTarget | null): PaymentOffer {
	if (null === target) {
		return refused('Ese pedido no existe.');
	}
	if (!holdsAnyRole(actor.roles, POLICIES.recordsPayments)) {
		return refused(ROLE_REFUSED);
	}
	if (null !== target.receivableId) {
		const isLinked = holdsAnyRole(actor.roles, POLICIES.receivables);
		return refused(
			billedPaymentMessage(target.receivableId),
			isLinked ? target.receivableId : null
		);
	}
	const modes = modesOf(actor, target);
	if (modes.length <= 0) {
		return refused(noModeReason(actor, target));
	}
	return { ok: true, modes, unavailable: unavailableOf(actor, target, modes) };
}

export type PostedPayment = {
	mode: PaymentMode;
	amount: number;
	method: PaymentMethod | undefined;
	/** A retained charge takes no method. */
	isRetained: boolean;
	date: string | undefined;
	today: string;
};

export type PostRefusal = { message: string; field: string | null };

function methodRefusal(mode: ModeOffer, posted: PostedPayment): PostRefusal | null {
	if (posted.isRetained || (undefined !== posted.method && mode.methods.includes(posted.method))) {
		return null;
	}
	const message = mode.methods.includes('OTHER')
		? 'Escoge el método'
		: 'Escoge «Efectivo» o «Transferencia»';
	return { message, field: 'payment_method' };
}

function isFutureRefused(mode: ModeOffer, { date, today }: PostedPayment): boolean {
	return undefined !== date && date > today && !mode.isFutureDateAllowed;
}

function isOverLimit(mode: ModeOffer, { amount }: PostedPayment): boolean {
	return null !== mode.limit && amount > mode.limit;
}

/** Checks a posted payment against the offer, giving the message the form itself gives. */
export function checkPosted(
	offer: Extract<PaymentOffer, { ok: true }>,
	posted: PostedPayment
): PostRefusal | null {
	const mode = offer.modes.find((each) => each.mode === posted.mode);
	if (undefined === mode) {
		const message =
			offer.unavailable[posted.mode] ?? 'Ese modo de pago no está disponible para este pedido.';
		return { message, field: null };
	}
	if (isFutureRefused(mode, posted)) {
		return { message: 'La fecha no puede ser futura', field: 'movement_date' };
	}
	if (isOverLimit(mode, posted)) {
		return { message: mode.limitMessage ?? 'Supera el límite.', field: 'amount' };
	}
	return methodRefusal(mode, posted);
}

/** What `receivablePaymentOffer` reads of a cuenta de cobro: its balance and why it takes no payment. */
export type ReceivablePaymentTarget = { id: number; balance: number; refusal: string | null };

/**
 * The offer for a cuenta de cobro: one Cobrar for its whole balance, in the office's methods.
 * Only a Sales rep, Manager or Admin pays it.
 */
export function receivablePaymentOffer(
	actor: Actor,
	target: ReceivablePaymentTarget | null
): PaymentOffer {
	if (null === target) {
		return refused('Esa cuenta de cobro no existe.');
	}
	if (!holdsAnyRole(actor.roles, POLICIES.receivables)) {
		return refused(ROLE_REFUSED);
	}
	if (null !== target.refusal) {
		return refused(target.refusal);
	}
	const mode: ModeOffer = {
		mode: 'COLLECT',
		methods: OFFICE_METHODS,
		isFutureDateAllowed: holdsAnyRole(actor.roles, POLICIES.postsFutureCash),
		limit: target.balance,
		limitMessage: `La cuenta de cobro se paga completa: ${formatBalance(target.balance)}.`,
		owed: { installment: target.balance, deposit: 0 }
	};
	return { ok: true, modes: [mode], unavailable: {} };
}

/** What `payrollPaymentOffer` reads of a liquidación: whether it is still a borrador. */
export type PayrollPaymentTarget = { status: 'DRAFT' | 'PAID' };

export type PayrollPaymentOffer =
	| { ok: true; methods: readonly PaymentMethod[]; isFutureDateAllowed: boolean }
	| { ok: false; message: string };

/** The offer for a liquidación: the office's methods, and nothing once it is paid. Only payroll's roles pay it. */
export function payrollPaymentOffer(
	actor: Actor,
	target: PayrollPaymentTarget | null
): PayrollPaymentOffer {
	if (null === target) {
		return { ok: false, message: 'Esa liquidación no existe.' };
	}
	if (!holdsAnyRole(actor.roles, POLICIES.payroll)) {
		return { ok: false, message: ROLE_REFUSED };
	}
	if ('PAID' === target.status) {
		return { ok: false, message: 'Esta liquidación ya se pagó.' };
	}
	return {
		ok: true,
		methods: OFFICE_METHODS,
		isFutureDateAllowed: holdsAnyRole(actor.roles, POLICIES.postsFutureCash)
	};
}
