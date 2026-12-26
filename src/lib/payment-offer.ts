import { ROLE_REFUSED } from './allows';
import { formatBalance } from './format';
import type { OrderPaymentConcept } from './orders';
import { holdsAnyRole, POLICIES, type Role } from './roles';
import type { PaymentMethod } from './server/services/cash';
import type { MoneyStatement } from './server/services/order-money';
import type { OrderStatus } from './server/services/orders';

export const PAYMENT_MODES = [
	'INSTALLMENT',
	'SECURITY_DEPOSIT',
	'REFUND',
	'CHARGE_INCIDENT',
	'OTHER'
] as const;

export type PaymentMode = (typeof PAYMENT_MODES)[number];

export type OfferedMode = PaymentMode | 'RECEIVABLE';

export const COLLECT_MODE = 'COLLECT';

export type PickedMode = OfferedMode | typeof COLLECT_MODE;

export const COLLECT_CONCEPTS = ['INSTALLMENT', 'SECURITY_DEPOSIT'] as const;

export type CollectConcept = (typeof COLLECT_CONCEPTS)[number];

const COLLECT_CONCEPT_NAMES: Record<CollectConcept, string> = {
	INSTALLMENT: 'saldo',
	SECURITY_DEPOSIT: 'depósito'
};

export function isCollectConcept(mode: unknown): mode is CollectConcept {
	return COLLECT_CONCEPTS.some((concept) => concept === mode);
}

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

export type ChargeSource = 'DEPOSIT' | 'NEW';

export type ModeOffer = {
	mode: OfferedMode;
	methods: readonly PaymentMethod[];
	limit: number | null;
	limitMessage: string | null;
	isFutureDateAllowed: boolean;
	sources?: readonly ChargeSource[];
	retainCap?: number;
	concepts?: readonly OrderPaymentConcept[];
};

export type PaymentRefusal = {
	ok: false;
	message: string;
	receivableLink: number | null;
};

export type PaymentOffer =
	| {
			ok: true;
			modes: ModeOffer[];
			unavailable: Partial<Record<OfferedMode, string>>;
			receivableLink: number | null;
	  }
	| PaymentRefusal;

function refused(message: string, receivableLink: number | null = null): PaymentRefusal {
	return { ok: false, message, receivableLink };
}

type Actor = { roles: readonly Role[] };

function isOffice(actor: Actor): boolean {
	return holdsAnyRole(actor.roles, POLICIES.orders);
}

function otherConcepts(actor: Actor, target: OrderPaymentTarget): OrderPaymentConcept[] {
	const canPayOut = holdsAnyRole(actor.roles, POLICIES.paysOut);
	const offered: [boolean, OrderPaymentConcept][] = [
		[canPayOut, 'INSTALLMENT_REFUND'],
		[canPayOut && target.hasCarrier, 'CARRIER_PAYMENT'],
		[canPayOut && 'CANCELLED' === target.status, 'CANCELLATION_FEE']
	];
	return offered.filter(([isOffered]) => isOffered).map(([, concept]) => concept);
}

type Base = Pick<ModeOffer, 'methods' | 'isFutureDateAllowed'>;

type Context = { actor: Actor; target: OrderPaymentTarget; base: Base; isDriver: boolean };

function installmentMode({ target, base }: Context): ModeOffer[] {
	const { INSTALLMENT } = target.money.concepts;
	return null === INSTALLMENT.refusal
		? [
				{
					...base,
					mode: 'INSTALLMENT',
					limit: INSTALLMENT.pending,
					limitMessage: INSTALLMENT.overLimitMessage
				}
			]
		: [];
}

function depositMode({ target, base }: Context): ModeOffer[] {
	const { pending } = target.money.concepts.SECURITY_DEPOSIT;
	return 0 < pending
		? [
				{
					...base,
					mode: 'SECURITY_DEPOSIT',
					limit: pending,
					limitMessage: `Supera el depósito pendiente (${formatBalance(pending)}).`
				}
			]
		: [];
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
	const takesNoOtherConcept = isDriver || null !== target.receivableId;
	const concepts = takesNoOtherConcept ? [] : otherConcepts(actor, target);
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
		...(canMove ? installmentMode(context) : []),
		...(canMove ? depositMode(context) : []),
		...refundMode(context),
		...(canMove && target.hasIncident ? chargeMode(context) : []),
		...otherMode(context)
	];
}

function refundReason(isDriver: boolean, status: OrderStatus): string {
	return isDriver && 'OUT_FOR_PICKUP' !== status
		? 'Se registra solo con el pedido en ruta de recogida.'
		: 'No hay depósito por devolver.';
}

function billedReason({ receivableId }: OrderPaymentTarget): string | null {
	return null === receivableId ? null : billedPaymentMessage(receivableId);
}

function otherReason(isDriver: boolean, target: OrderPaymentTarget): string {
	const refusal = isDriver ? ROLE_REFUSED : 'Ese concepto no está disponible para este pedido.';
	return billedReason(target) ?? refusal;
}

function unavailableReason(actor: Actor, target: OrderPaymentTarget, mode: PaymentMode): string {
	const isDriver = !isOffice(actor);
	const offRoad = isDriver && !ON_THE_ROAD.includes(target.status) ? OFF_THE_ROAD_REFUSAL : null;
	const { INSTALLMENT, DAMAGE_CHARGE } = target.money.concepts;
	const reasons: Record<PaymentMode, string> = {
		INSTALLMENT: offRoad ?? INSTALLMENT.refusal ?? NOTHING_TO_COLLECT,
		SECURITY_DEPOSIT: offRoad ?? 'No hay depósito pendiente.',
		REFUND: refundReason(isDriver, target.status),
		CHARGE_INCIDENT: offRoad ?? DAMAGE_CHARGE.refusal ?? NOTHING_TO_COLLECT,
		OTHER: otherReason(isDriver, target)
	};
	return reasons[mode];
}

function unavailableOf(actor: Actor, target: OrderPaymentTarget, modes: ModeOffer[]) {
	const missing = PAYMENT_MODES.filter((mode) => !modes.some((offered) => offered.mode === mode));
	return Object.fromEntries(missing.map((mode) => [mode, unavailableReason(actor, target, mode)]));
}

function noModeReason(actor: Actor, target: OrderPaymentTarget): string {
	const billed = billedReason(target);
	if (null !== billed) {
		return billed;
	}
	if (!isOffice(actor) && !ON_THE_ROAD.includes(target.status)) {
		return OFF_THE_ROAD_REFUSAL;
	}
	return target.money.concepts.INSTALLMENT.refusal ?? NOTHING_TO_COLLECT;
}

function receivableLinkOf(actor: Actor, { receivableId }: OrderPaymentTarget): number | null {
	return holdsAnyRole(actor.roles, POLICIES.receivables) ? receivableId : null;
}

export function paymentOffer(actor: Actor, target: OrderPaymentTarget | null): PaymentOffer {
	if (null === target) {
		return refused('Ese pedido no existe.');
	}
	if (!holdsAnyRole(actor.roles, POLICIES.recordsPayments)) {
		return refused(ROLE_REFUSED);
	}
	const receivableLink = receivableLinkOf(actor, target);
	const modes = modesOf(actor, target);
	if (modes.length <= 0) {
		return refused(noModeReason(actor, target), receivableLink);
	}
	return { ok: true, modes, unavailable: unavailableOf(actor, target, modes), receivableLink };
}

export type PostedPayment = {
	mode: OfferedMode;
	amount: number;
	method: PaymentMethod | undefined;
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

export type CollectOffer = ModeOffer & { mode: CollectConcept };

function isCollectOffer(mode: ModeOffer): mode is CollectOffer {
	return isCollectConcept(mode.mode);
}

export function collectModes(offer: PaymentOffer): CollectOffer[] {
	const modes = offer.ok ? offer.modes.filter(isCollectOffer) : [];
	return COLLECT_CONCEPTS.flatMap((concept) => modes.filter((each) => each.mode === concept));
}

export function nextCollectConcept(offer: PaymentOffer, saved: unknown): CollectConcept | null {
	const pending = collectModes(offer).map(({ mode }) => mode);
	const other = COLLECT_CONCEPTS.find((concept) => concept !== saved && pending.includes(concept));
	return isCollectConcept(saved) ? (other ?? null) : null;
}

export function remainingToCollect(modes: CollectOffer[], picked: CollectConcept): string | null {
	const other = modes.find((each) => each.mode !== picked);
	if (undefined === other) {
		return null;
	}
	return `Queda por cobrar: ${COLLECT_CONCEPT_NAMES[other.mode]} ${formatBalance(other.limit ?? 0)}`;
}

export type ReceivablePaymentTarget = { id: number; balance: number; refusal: string | null };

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
		mode: 'RECEIVABLE',
		methods: OFFICE_METHODS,
		isFutureDateAllowed: holdsAnyRole(actor.roles, POLICIES.postsFutureCash),
		limit: target.balance,
		limitMessage: `La cuenta de cobro se paga completa: ${formatBalance(target.balance)}.`
	};
	return { ok: true, modes: [mode], unavailable: {}, receivableLink: null };
}

export type PayrollPaymentTarget = { status: 'DRAFT' | 'PAID' };

export type PayrollPaymentOffer =
	| { ok: true; methods: readonly PaymentMethod[]; isFutureDateAllowed: boolean }
	| { ok: false; message: string };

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
