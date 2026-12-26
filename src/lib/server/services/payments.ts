import { z } from 'zod';
import { getTodaysDate } from '#lib/datetime.ts';
import {
	FEE_SOURCES,
	ORDER_PAYMENT_CONCEPTS,
	RETAINED_FROM_DEPOSIT,
	type OrderPaymentConcept
} from '#lib/orders.ts';
import {
	checkPosted,
	type PostRefusal,
	orderPaymentTarget,
	paymentOffer,
	payrollPaymentOffer,
	receivablePaymentOffer,
	COLLECT_MODE,
	PAYMENT_MODES,
	type ModeOffer,
	type PaymentOffer,
	type PayrollPaymentOffer
} from '#lib/payment-offer.ts';
import { parsePesos } from '#lib/payroll.ts';
import type { LatestCuadre } from '#lib/latest-cuadre.ts';
import { hasCashTab, POLICIES, type Role } from '#lib/roles.ts';
import { requireRole, type Actor } from '../actor';
import { invalid, messageRefusal, refusal, type Refusal, type SaveResult } from '../result';
import {
	PAYMENT_METHODS,
	recordLinkedMovement,
	recordLinkedMovements,
	type LinkedMovement
} from './cash';
import { getCashStatement, getLatestCuadre } from './cash-handovers';
import { readBankAccount } from './contacts';
import { listActiveIncidents, type ActiveIncident } from './incidents';
import type { MoneyStatement } from './order-money';
import { getPayrollRun, openWeek, payRun, type Draft, type PayrollWeek } from './payroll';
import { getOrderDetail, type Order, type OrderDetail, type TripKind } from './orders';
import { blankable } from './priced-documents';
import { getReceivableDetail, recordReceivablePayment, type ReceivableDetail } from './receivables';

const pedidoSchema = z.coerce.number().int().positive();

const blankAsMissing = (value: unknown) => ('' === value ? undefined : value);

const postedSchema = z.object({
	pedido: pedidoSchema,
	mode: z.enum(PAYMENT_MODES, 'Escoge qué vas a registrar'),
	concept: z.preprocess(
		blankAsMissing,
		z.enum(ORDER_PAYMENT_CONCEPTS, 'Escoge el concepto').optional()
	),
	payment_method: z.preprocess(
		blankAsMissing,
		z.enum(PAYMENT_METHODS, 'Escoge el método').optional()
	),
	amount: z.string().default(''),
	movement_date: z.string().optional(),
	trip: z.preprocess(blankAsMissing, z.enum(['DELIVERY', 'PICKUP']).optional()),
	fee_source: z.preprocess(blankAsMissing, z.enum(FEE_SOURCES).optional()),
	payee: blankable,
	description: blankable
});

type Posted = z.output<typeof postedSchema>;

export type PayableCarrier = { trip: TripKind; name: string; bankAccount: string | null };

export type PaymentOptions = { clientBankAccount: string | null; carriers: PayableCarrier[] };

type OrderCarrier = { trip: TripKind; carrier: NonNullable<Order['delivery']['carrier']> };

function carriersOf(order: Order): OrderCarrier[] {
	const trips: [TripKind, Order['delivery']['carrier']][] = [
		['DELIVERY', order.delivery.carrier],
		['PICKUP', order.pickup.carrier]
	];
	const carriers = trips.flatMap(([trip, carrier]) =>
		null === carrier ? [] : [{ trip, carrier }]
	);
	return carriers.filter(
		(entry, index) => index === carriers.findIndex((other) => other.carrier.id === entry.carrier.id)
	);
}

async function findBankAccount(db: D1Database, contactId: number): Promise<string | null> {
	const row = await db
		.prepare('select attributes from contacts where id = ?')
		.bind(contactId)
		.first<{ attributes: string }>();
	return null === row ? null : readBankAccount(row.attributes);
}

async function getPaymentOptions(db: D1Database, order: Order): Promise<PaymentOptions> {
	const carriers = carriersOf(order);
	const [clientBankAccount, ...accounts] = await Promise.all(
		[order.clientId, ...carriers.map((entry) => entry.carrier.id)].map((id) =>
			findBankAccount(db, id)
		)
	);
	return {
		clientBankAccount,
		carriers: carriers.map(({ trip, carrier }, index) => ({
			trip,
			name: carrier.name,
			bankAccount: accounts[index]
		}))
	};
}

export type PaymentForm = {
	order: OrderDetail;
	offer: PaymentOffer;
	options: PaymentOptions;
	activeIncidents: ActiveIncident[];
	latestCuadre: LatestCuadre | null;
	today: string;
};

async function readOwnLatestCuadre(db: D1Database, actor: Actor): Promise<LatestCuadre | null> {
	return null === actor.employeeId ? null : getLatestCuadre(db, actor.employeeId);
}

export async function getPaymentForm(
	db: D1Database,
	input: { pedido: unknown },
	actor: Actor | null
): Promise<PaymentForm | null> {
	requireRole(actor, POLICIES.recordsPayments);
	const order = await getOrderDetail(db, input.pedido, actor);
	if (null === order) {
		return null;
	}
	const [options, activeIncidents, latestCuadre] = await Promise.all([
		getPaymentOptions(db, order),
		order.hasIncident ? listActiveIncidents(db, order.id, actor) : [],
		readOwnLatestCuadre(db, actor)
	]);
	return {
		order,
		offer: paymentOffer(actor, orderPaymentTarget(order)),
		options,
		activeIncidents,
		latestCuadre,
		today: getTodaysDate()
	};
}

export type ReceivablePaymentForm = {
	receivable: ReceivableDetail;
	offer: PaymentOffer;
	options: PaymentOptions;
	latestCuadre: LatestCuadre | null;
	today: string;
};

export async function getReceivablePaymentForm(
	db: D1Database,
	input: { cuenta: unknown },
	actor: Actor | null
): Promise<ReceivablePaymentForm | null> {
	requireRole(actor, POLICIES.receivables);
	const receivable = await getReceivableDetail(db, input.cuenta, actor);
	if (null === receivable) {
		return null;
	}
	const clientBankAccount = await findBankAccount(db, receivable.client.contactId);
	return {
		receivable,
		offer: receivablePaymentOffer(actor, {
			id: receivable.id,
			balance: receivable.balance,
			refusal: receivable.allows.payment
		}),
		options: { clientBankAccount, carriers: [] },
		latestCuadre: await readOwnLatestCuadre(db, actor),
		today: getTodaysDate()
	};
}

export type PayrollPaymentForm = {
	run: {
		id: number;
		status: 'DRAFT' | 'PAID';
		employeeName: string;
		weekNumber: number;
		periodStart: string;
		periodEnd: string;
		netPay: number;
		paymentDate: string;
		bankAccount: string | null;
	};
	offer: PayrollPaymentOffer;
	today: string;
};

export async function getPayrollPaymentForm(
	db: D1Database,
	input: { liquidacion: unknown },
	actor: Actor | null
): Promise<PayrollPaymentForm | null> {
	requireRole(actor, POLICIES.payroll);
	const found = await getPayrollRun(db, input.liquidacion, actor);
	if (null === found) {
		return null;
	}
	const week = await openWeek(db, { employeeId: found.employeeId, week: found.periodStart }, actor);
	if (null === week || null === week.draft) {
		return null;
	}
	return {
		run: describeRun(found.id, week as WeekWithDraft),
		offer: payrollPaymentOffer(actor, { status: week.draft.status }),
		today: getTodaysDate()
	};
}

type WeekWithDraft = PayrollWeek & { draft: Draft };

function describeRun(id: number, { draft, employees, periodStart, periodEnd }: WeekWithDraft) {
	return {
		id,
		status: draft.status,
		employeeName: employees.find((employee) => employee.id === draft.employeeId)?.fullName ?? '',
		weekNumber: draft.weekNumber,
		periodStart,
		periodEnd,
		netPay: draft.netPay,
		paymentDate: draft.paymentDate,
		bankAccount: draft.employeeBankAccount
	};
}

type Retention = NonNullable<LinkedMovement['retention']>;

function payeeOf(order: Order, posted: Posted): string | Refusal {
	if ('CARRIER_PAYMENT' !== posted.concept) {
		return order.client.name;
	}
	const carriers = carriersOf(order);
	if (0 === carriers.length) {
		return messageRefusal('Este pedido no tiene transportador.');
	}
	const chosen =
		1 === carriers.length ? carriers[0] : carriers.find((entry) => entry.trip === posted.trip);
	if (undefined === chosen) {
		return refusal('trip', 'Escoge a cuál transportador');
	}
	return posted.payee ?? chosen.carrier.name;
}

function feeRetention(
	money: MoneyStatement,
	source: Posted['fee_source']
): Retention | Refusal | null {
	const fee = money.concepts.CANCELLATION_FEE;
	if (null !== fee.refusal) {
		return messageRefusal(fee.refusal);
	}
	if (undefined === source) {
		return refusal('fee_source', 'Escoge de dónde sale el cargo');
	}
	if ('NEW' === source) {
		return null;
	}
	const side = fee.sources[source];
	const concept = 'INSTALLMENTS' === source ? 'INSTALLMENT_REFUND' : 'DEPOSIT_REFUND';
	return { concept, available: side.cap, message: side.message };
}

function chargeRetention(
	money: MoneyStatement,
	mode: ModeOffer,
	posted: Posted
): Retention | Refusal | null {
	if (null === (posted.description ?? null)) {
		return refusal('description', 'Escribe qué se cobra');
	}
	if ('NEW' === posted.fee_source) {
		return null;
	}
	if ('DEPOSIT' !== posted.fee_source || !mode.sources?.includes('DEPOSIT')) {
		return refusal('fee_source', 'Escoge de dónde sale el cobro');
	}
	const side = money.concepts.DAMAGE_CHARGE.sources.DEPOSIT;
	return { concept: 'DEPOSIT_REFUND', available: side.cap, message: side.message };
}

function isRetained(posted: Posted): boolean {
	return 'CHARGE_INCIDENT' === posted.mode && 'DEPOSIT' === posted.fee_source;
}

function withRetainedMethod(input: unknown, posted: Posted): unknown {
	if (!isRetained(posted)) {
		return input;
	}
	return { ...(input as object), payment_method: 'OTHER', other_method: RETAINED_FROM_DEPOSIT };
}

type Written = { order: OrderDetail; input: unknown; posted: Posted; mode: ModeOffer };

const OTHER_CONCEPT_ROLES: Partial<Record<OrderPaymentConcept, readonly Role[]>> = {
	INSTALLMENT_REFUND: POLICIES.paysOut,
	CARRIER_PAYMENT: POLICIES.paysOut,
	CANCELLATION_FEE: POLICIES.paysOut
};

const OWN_MODE_CONCEPTS: readonly OrderPaymentConcept[] = ['INSTALLMENT', 'SECURITY_DEPOSIT'];

function conceptRefusal(actor: Actor, concept: OrderPaymentConcept) {
	if (OWN_MODE_CONCEPTS.includes(concept)) {
		return messageRefusal('Ese concepto no está disponible para este pedido.');
	}
	requireRole(actor, OTHER_CONCEPT_ROLES[concept] ?? []);
	return null;
}

function otherLink(
	actor: Actor,
	written: Written,
	concept: OrderPaymentConcept
): LinkedMovement | Refusal {
	const { order, input, posted } = written;
	const refused = conceptRefusal(actor, concept);
	if (null !== refused) {
		return refused;
	}
	const payee = payeeOf(order, posted);
	if ('string' !== typeof payee) {
		return payee;
	}
	const retention =
		'CANCELLATION_FEE' === concept ? feeRetention(order.money, posted.fee_source) : null;
	if (null !== retention && 'ok' in retention) {
		return retention;
	}
	const link = { form: input, concept, entityType: 'ORDER', entityId: order.id, payee };
	return null === retention ? link : { ...link, retention };
}

async function writeOther(db: D1Database, actor: Actor, written: Written) {
	if (undefined === written.posted.concept) {
		return refusal('concept', 'Escoge el concepto');
	}
	const link = otherLink(actor, written, written.posted.concept);
	return 'ok' in link ? link : recordLinkedMovement(db, link, actor);
}

async function writeCharge(db: D1Database, actor: Actor, written: Written) {
	const { order, input, posted, mode } = written;
	const retention = chargeRetention(order.money, mode, posted);
	if (null !== retention && 'ok' in retention) {
		return retention;
	}
	return recordLinkedMovement(
		db,
		{
			form: withRetainedMethod(input, posted),
			concept: 'DAMAGE_CHARGE',
			entityType: 'ORDER',
			entityId: order.id,
			payee: order.client.name,
			description: posted.description ?? undefined,
			retention: retention ?? undefined
		},
		actor
	);
}

function writeByMode(
	db: D1Database,
	actor: Actor,
	written: Written
): Promise<SaveResult<{ id: number }>> | SaveResult<{ id: number }> {
	const { order, input, posted } = written;
	const base = { entityType: 'ORDER', entityId: order.id, payee: order.client.name } as const;
	switch (posted.mode) {
		case 'INSTALLMENT':
		case 'SECURITY_DEPOSIT':
			return recordLinkedMovement(db, { ...base, form: input, concept: posted.mode }, actor);
		case 'REFUND':
			return recordLinkedMovement(db, { ...base, form: input, concept: 'DEPOSIT_REFUND' }, actor);
		case 'CHARGE_INCIDENT':
			return writeCharge(db, actor, written);
		case 'OTHER':
			return writeOther(db, actor, written);
	}
}

function refusalOf(refused: PostRefusal): Refusal {
	return null === refused.field
		? messageRefusal(refused.message)
		: refusal(refused.field, refused.message);
}

function requireOtherConceptRole(actor: Actor, { mode, concept }: Posted) {
	const roles = undefined === concept ? undefined : OTHER_CONCEPT_ROLES[concept];
	if ('OTHER' === mode && undefined !== roles) {
		requireRole(actor, roles);
	}
}

function checkAgainst(actor: Actor, offer: Extract<PaymentOffer, { ok: true }>, posted: Posted) {
	requireOtherConceptRole(actor, posted);
	const amount = parsePesos(posted.amount);
	if (!(0 < amount)) {
		return refusal('amount', 'Escribe un valor mayor que cero');
	}
	const refused = checkPosted(offer, {
		mode: posted.mode,
		amount,
		method: posted.payment_method,
		isRetained: isRetained(posted),
		date: posted.movement_date || undefined,
		today: getTodaysDate()
	});
	return null === refused ? null : refusalOf(refused);
}

async function recordReceivableCollection(
	db: D1Database,
	input: { cuenta: unknown },
	actor: Actor
): Promise<SaveResult<{ id: number }>> {
	requireRole(actor, POLICIES.receivables);
	const form = await getReceivablePaymentForm(db, input, actor);
	if (null === form) {
		return messageRefusal('Esa cuenta de cobro no existe.');
	}
	if (!form.offer.ok) {
		return messageRefusal(form.offer.message);
	}
	const posted = input as Record<string, string | undefined>;
	const refused = checkReceivable(form.offer, posted);
	if (null !== refused) {
		return refused;
	}
	return recordReceivablePayment(db, { ...input, id: form.receivable.id }, actor);
}

function checkReceivable(
	offer: Extract<PaymentOffer, { ok: true }>,
	posted: Record<string, string | undefined>
) {
	const method = PAYMENT_METHODS.find((each) => each === posted.payment_method);
	const refused = checkPosted(offer, {
		mode: 'RECEIVABLE',
		amount: parsePesos(posted.amount ?? ''),
		method,
		isRetained: false,
		date: posted.movement_date || undefined,
		today: getTodaysDate()
	});
	return null === refused ? null : refusalOf(refused);
}

function recordOnLinkedTarget(
	db: D1Database,
	input: unknown,
	actor: Actor
): Promise<SaveResult<{ id: number }>> | null {
	const { cuenta, liquidacion, mode } = input as {
		cuenta?: unknown;
		liquidacion?: unknown;
		mode?: unknown;
	};
	if (undefined !== cuenta) {
		return recordReceivableCollection(db, input as { cuenta: unknown }, actor);
	}
	if (COLLECT_MODE === mode) {
		return recordCollection(db, input, actor);
	}
	return undefined === liquidacion ? null : payRun(db, input, actor);
}

const COLLECT_ROWS = [
	{ mode: 'INSTALLMENT', field: 'saldo_amount' },
	{ mode: 'SECURITY_DEPOSIT', field: 'deposit_amount' }
] as const;

const collectSchema = z.object({
	pedido: pedidoSchema,
	payment_method: z.preprocess(
		blankAsMissing,
		z.enum(PAYMENT_METHODS, 'Escoge el método').optional()
	),
	saldo_amount: z.string().default(''),
	deposit_amount: z.string().default(''),
	movement_date: z.string().optional()
});

function checkCollectRows(
	offer: Extract<PaymentOffer, { ok: true }>,
	posted: z.output<typeof collectSchema>
) {
	for (const { mode, field } of COLLECT_ROWS) {
		const amount = parsePesos(posted[field]);
		const refused =
			0 < amount
				? checkPosted(offer, {
						mode,
						amount,
						method: posted.payment_method,
						isRetained: false,
						date: posted.movement_date || undefined,
						today: getTodaysDate()
					})
				: null;
		if (null !== refused) {
			return null === refused.field
				? messageRefusal(refused.message)
				: refusal('amount' === refused.field ? field : refused.field, refused.message);
		}
	}
	return null;
}

function collectMovements(order: OrderDetail, input: unknown): LinkedMovement[] {
	const posted = input as Record<(typeof COLLECT_ROWS)[number]['field'], string>;
	return COLLECT_ROWS.map(({ mode, field }) => ({ mode, amount: parsePesos(posted[field] ?? '') }))
		.filter(({ amount }) => 0 < amount)
		.map(({ mode, amount }, index) => ({
			form: {
				...(input as object),
				amount: String(amount),
				...(0 < index && { notes: undefined })
			},
			concept: mode,
			entityType: 'ORDER',
			entityId: order.id,
			payee: order.client.name
		}));
}

async function recordCollection(
	db: D1Database,
	input: unknown,
	actor: Actor
): Promise<SaveResult<{ id: number }>> {
	const parsed = collectSchema.safeParse(input);
	if (!parsed.success) {
		return invalid(parsed.error);
	}
	const order = await getOrderDetail(db, parsed.data.pedido, actor);
	if (null === order) {
		return messageRefusal('Ese pedido no existe.');
	}
	const offer = paymentOffer(actor, orderPaymentTarget(order));
	if (!offer.ok) {
		return messageRefusal(offer.message);
	}
	const movements = collectMovements(order, input);
	if (0 === movements.length) {
		return messageRefusal('Escribe al menos un valor mayor que cero');
	}
	const refused = checkCollectRows(offer, parsed.data);
	if (null !== refused) {
		return refused;
	}
	const saved = await recordLinkedMovements(db, movements, actor);
	return saved.ok ? { ok: true, id: saved.ids[0] } : saved;
}

export async function recordPayment(
	db: D1Database,
	input: unknown,
	actor: Actor | null
): Promise<SaveResult<{ id: number }>> {
	requireRole(actor, POLICIES.recordsPayments);
	const linked = recordOnLinkedTarget(db, input, actor);
	if (null !== linked) {
		return linked;
	}
	const parsed = postedSchema.safeParse(input);
	if (!parsed.success) {
		return invalid(parsed.error);
	}
	const posted = parsed.data;
	const order = await getOrderDetail(db, posted.pedido, actor);
	if (null === order) {
		return messageRefusal('Ese pedido no existe.');
	}
	const offer = paymentOffer(actor, orderPaymentTarget(order));
	if (!offer.ok) {
		return messageRefusal(offer.message);
	}
	const refused = checkAgainst(actor, offer, posted);
	if (null !== refused) {
		return refused;
	}
	const mode = offer.modes.find((each) => each.mode === posted.mode)!;
	return writeByMode(db, actor, { order, input, posted, mode });
}

export async function getEnvelopeAfterPayment(
	db: D1Database,
	saved: { order: Pick<OrderDetail, 'payments'>; movementId: string | null },
	actor: Actor
): Promise<{ amount: number; employeeId: number } | null> {
	const payment = saved.order.payments.find((each) => String(each.id) === saved.movementId);
	if (
		undefined === payment ||
		'CASH' !== payment.method ||
		null === actor.employeeId ||
		!hasCashTab(actor.roles)
	) {
		return null;
	}
	const statement = await getCashStatement(db, { employee_id: actor.employeeId }, actor);
	return null === statement ? null : { amount: statement.closing, employeeId: actor.employeeId };
}
