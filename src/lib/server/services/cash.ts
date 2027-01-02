import { z } from 'zod';
import { getMonthRange, getTodaysDate } from '#lib/datetime.ts';
import { ORDER_INFLOWS, ORDER_PAYMENT_CONCEPTS, requiresAccount } from '#lib/orders.ts';
import { CASH_CONCEPT_LABELS } from '#lib/labels.ts';
import { PAYMENT_METHODS, type PaymentMethod } from '#lib/payment-methods.ts';
import { parsePesos } from '#lib/payroll.ts';
import type { SettingKey } from '#lib/settings.ts';
import { hasCashTab, POLICIES, type Role } from '#lib/roles.ts';
import { hasAnyRole, refusedFor, requireRole, rolesSchema, type Actor } from '../actor';
import { auditedInsert, auditedUpdate } from '../audit';
import {
	containing,
	optional,
	orderBySql,
	PAGE_SIZE,
	paginate,
	sortFields,
	type Clause
} from '../query';
import { invalid, messageRefusal, refusal, type Refusal, type SaveResult } from '../result';
import {
	buildMoneyStatement,
	readMoneyFigures,
	withoutMovement,
	type ConceptMoney
} from './order-money';
import { findAnchorDate } from './cash-handovers';
import { firstNoteStatements, hasNotesSql, noteStatements, readNotes, type Note } from './notes';
import { COMPANY_SETTINGS, readSettings, type CompanySettings } from './settings';

export const CASH_CONCEPTS = [
	'INSTALLMENT',
	'SECURITY_DEPOSIT',
	'INSTALLMENT_REFUND',
	'DEPOSIT_REFUND',
	'PAYROLL',
	'CARRIER_PAYMENT',
	'CANCELLATION_FEE',
	'DAMAGE_CHARGE',
	'OTHER_INCOME',
	'TRANSPORT_EXPENSE',
	'SUPPLIES_EXPENSE',
	'RENT',
	'OTHER_EXPENSE'
] as const;

export type CashConcept = (typeof CASH_CONCEPTS)[number];

const INFLOW_CONCEPTS: readonly CashConcept[] = [...ORDER_INFLOWS, 'OTHER_INCOME'];

export { PAYMENT_METHODS, type PaymentMethod };

export const EXPENSE_CONCEPTS = [
	'TRANSPORT_EXPENSE',
	'SUPPLIES_EXPENSE',
	'RENT',
	'OTHER_EXPENSE'
] as const satisfies readonly CashConcept[];

const STANDALONE_CONCEPTS: readonly CashConcept[] = ['OTHER_INCOME', ...EXPENSE_CONCEPTS];

export const movementAttributesSchema = z.object({
	description: z.string().min(1).optional(),
	bank_account: z.string().min(1).optional(),
	other_method: z.string().min(1).optional(),
	paid_by_employee_id: z.number().int().positive().optional(),
	holder_employee_id: z.number().int().positive().optional(),
	receivable_id: z.number().int().positive().optional(),
	receivable_payment: z.string().min(1).optional()
});

export function readMovementAttributes(json: string): z.infer<typeof movementAttributesSchema> {
	return movementAttributesSchema.parse(JSON.parse(json));
}

export const movementSchema = z
	.object({
		concept: z.enum(CASH_CONCEPTS),
		payment_method: z.enum(PAYMENT_METHODS),
		amount: z.number().int(),
		movement_date: z.iso.date(),
		entity_type: z.string().nullable(),
		entity_id: z.number().int().nullable(),
		payee: z.string().min(1).nullable().default(null),
		reverses_id: z.number().int().nullable().default(null),
		attributes: movementAttributesSchema
	})
	.refine(
		({ concept, attributes }) =>
			!STANDALONE_CONCEPTS.includes(concept) || undefined !== attributes.description,
		{ message: 'Escribe la descripción', path: ['attributes', 'description'] }
	);

export type Movement = z.input<typeof movementSchema>;

const NEXT_RECEIPT_NUMBER = `select max(
	coalesce(max(receipt_number), 0) + 1,
	coalesce((select cast(value as integer) from settings where key = ?), 1)
) from cash_movements where (amount > 0) = ?`;

function nextReceiptSetting(isInflow: boolean): SettingKey {
	return isInflow ? 'CASH_NEXT_INFLOW_RECEIPT' : 'CASH_NEXT_OUTFLOW_RECEIPT';
}

export function movementStatements(
	db: D1Database,
	actor: Actor,
	movement: Movement
): D1PreparedStatement[] {
	const { attributes, ...columns } = movementSchema.parse(movement);
	const isInflow = 0 < columns.amount;
	const receiptParameters = [nextReceiptSetting(isInflow), Number(isInflow)];
	const holder = { holder_employee_id: holderOf(actor, { ...columns, attributes }) };
	return auditedInsert(db, {
		table: 'cash_movements',
		entityType: 'CASH_MOVEMENT',
		actor,
		values: { ...columns, attributes: JSON.stringify({ ...attributes, ...holder }) },
		computed: { receipt_number: { sql: NEXT_RECEIPT_NUMBER, params: receiptParameters } }
	});
}

function holderOf(
	actor: Actor,
	movement: Pick<z.output<typeof movementSchema>, 'reverses_id' | 'attributes'>
): number | undefined {
	if (null !== movement.reverses_id) {
		return movement.attributes.holder_employee_id;
	}
	return movement.attributes.paid_by_employee_id ?? actor.employeeId ?? undefined;
}

export const DIRECTIONS = ['IN', 'OUT'] as const;

const directionSchema = z.object({
	direction: z.enum(DIRECTIONS, 'Escoge si es una entrada o una salida')
});

function requiredText(message: string) {
	return z.string(message).trim().min(1, message);
}

const optionalText = z
	.string()
	.trim()
	.optional()
	.transform((value) => value || undefined);

const AMOUNT_MESSAGE = 'Escribe un valor mayor que cero';
const amountSchema = z
	.string(AMOUNT_MESSAGE)
	.transform(parsePesos)
	.pipe(
		z
			.number()
			.int()
			.positive(AMOUNT_MESSAGE)
			.max(999_999_999, 'Escribe un valor de hasta $999.999.999')
	);

function partyShape(isInflow: boolean) {
	return {
		description: requiredText('Escribe la descripción'),
		payee: requiredText(isInflow ? 'Escribe de quién se recibió' : 'Escribe a quién se le pagó')
	};
}

const DATE_MESSAGE = 'Escribe la fecha';

function typedDateSchema(actor: Actor) {
	const isFutureAllowed = hasAnyRole(actor, POLICIES.postsFutureCash);
	return z
		.string(DATE_MESSAGE)
		.pipe(z.iso.date(DATE_MESSAGE))
		.refine((date) => isFutureAllowed || date <= getTodaysDate(), 'La fecha no puede ser futura');
}

function entryBase(actor: Actor) {
	return z.object({
		payment_method: z.enum(PAYMENT_METHODS, 'Escoge el método'),
		other_method: optionalText,
		bank_account: optionalText,
		movement_date: typedDateSchema(actor),
		notes: optionalText
	});
}

type EntryForm = z.infer<ReturnType<typeof entryBase>>;

function checkMethod<T extends z.ZodType<EntryForm>>(isAccountRequired: boolean, schema: T): T {
	return schema
		.refine((form) => 'OTHER' !== form.payment_method || undefined !== form.other_method, {
			path: ['other_method'],
			message: 'Escribe el medio de pago'
		})
		.refine((form) => !isAccountRequired || !isTransfer(form) || undefined !== form.bank_account, {
			path: ['bank_account'],
			message: 'Escribe la cuenta de destino'
		});
}

function isTransfer(form: { payment_method: PaymentMethod }): boolean {
	return 'TRANSFER' === form.payment_method;
}

function toAttributes(
	form: EntryForm & { description?: string; paid_by_employee_id?: number }
): Movement['attributes'] {
	return {
		description: form.description,
		...methodDetails(form),
		paid_by_employee_id: form.paid_by_employee_id
	};
}

function withFirstNote(
	db: D1Database,
	actor: Actor,
	{ movement, note }: { movement: Movement; note: string | undefined }
): D1PreparedStatement[] {
	return [
		...movementStatements(db, actor, movement),
		...firstNoteStatements(db, { subject: 'CASH_MOVEMENT', text: note }, actor)
	];
}

async function insertMovement(
	db: D1Database,
	actor: Actor,
	{ note, ...movement }: Movement & { note: string | undefined }
): Promise<SaveResult<{ id: number }>> {
	const [inserted] = await db.batch(withFirstNote(db, actor, { movement, note }));
	return { ok: true, id: inserted.meta.last_row_id };
}

const CONCEPT_MESSAGE = 'Escoge el concepto';
const PAID_BY_MESSAGE = 'Solo un gasto en efectivo sale del efectivo por entregar de un empleado';
const NO_TAB_MESSAGE = 'Esa persona no tiene efectivo por entregar';

const paidBySchema = z.preprocess(
	(value) => ('' === value ? undefined : value),
	z.coerce.number().int().positive().optional()
);

const inflowSchema = (actor: Actor) =>
	checkMethod(
		false,
		entryBase(actor).extend({
			concept: z.literal('OTHER_INCOME', CONCEPT_MESSAGE).default('OTHER_INCOME'),
			...partyShape(true),
			amount: amountSchema,
			paid_by_employee_id: paidBySchema
		})
	).refine((form) => undefined === form.paid_by_employee_id, {
		path: ['paid_by_employee_id'],
		message: PAID_BY_MESSAGE
	});

const outflowSchema = (actor: Actor) =>
	checkMethod(
		true,
		entryBase(actor).extend({
			concept: z.enum(EXPENSE_CONCEPTS, CONCEPT_MESSAGE).default('OTHER_EXPENSE'),
			...partyShape(false),
			amount: amountSchema,
			paid_by_employee_id: paidBySchema
		})
	).refine((form) => undefined === form.paid_by_employee_id || 'CASH' === form.payment_method, {
		path: ['paid_by_employee_id'],
		message: PAID_BY_MESSAGE
	});

export async function employeeHasTab(db: D1Database, employeeId: number): Promise<boolean> {
	const row = await db
		.prepare(
			`select users.roles from employees left join users on users.employee_id = employees.id
			where employees.id = ?`
		)
		.bind(employeeId)
		.first<{ roles: string | null }>();
	return null !== row && hasCashEnvelope(row);
}

export function hasCashEnvelope(row: { roles: string | null }): boolean {
	return null === row.roles || hasCashTab(parseRoles(row.roles));
}

export function hasActiveCashEnvelope(row: {
	roles: string | null;
	active?: number | null;
}): boolean {
	return null !== row.roles && 1 === row.active && hasCashEnvelope(row);
}

export function parseRoles(json: string): Role[] {
	return rolesSchema.parse(JSON.parse(json));
}

async function isPaidByValid(db: D1Database, paidBy: number | undefined): Promise<boolean> {
	return undefined === paidBy || (await employeeHasTab(db, paidBy));
}

export async function recordMovement(
	db: D1Database,
	input: unknown,
	actor: Actor | null
): Promise<SaveResult<{ id: number }>> {
	requireRole(actor, POLICIES.managesCash);
	const direction = directionSchema.safeParse(input);
	if (!direction.success) {
		return invalid(direction.error);
	}
	const isInflow = 'IN' === direction.data.direction;
	const form = (isInflow ? inflowSchema : outflowSchema)(actor).safeParse(input);
	if (!form.success) {
		return invalid(form.error);
	}
	if (!(await isPaidByValid(db, form.data.paid_by_employee_id))) {
		return messageRefusal(NO_TAB_MESSAGE, 'paid_by_employee_id');
	}
	return insertMovement(db, actor, {
		concept: form.data.concept,
		payment_method: form.data.payment_method,
		amount: isInflow ? form.data.amount : -form.data.amount,
		movement_date: form.data.movement_date,
		entity_type: null,
		entity_id: null,
		payee: form.data.payee,
		attributes: toAttributes(form.data),
		note: form.data.notes
	});
}

export type LinkedMovement = {
	form: unknown;
	concept: CashConcept;
	entityType: string;
	entityId: number;
	payee: string;
	description?: string;
	retention?: { concept: CashConcept; available: number; message: string };
};

type LinkedForm = EntryForm & { amount: number };

function linkedStatements(
	db: D1Database,
	actor: Actor,
	{ movement, form }: { movement: LinkedMovement; form: LinkedForm }
): [D1PreparedStatement[], D1PreparedStatement[]] {
	const written = {
		payment_method: form.payment_method,
		movement_date: form.movement_date,
		entity_type: movement.entityType,
		entity_id: movement.entityId,
		payee: movement.payee,
		attributes: toAttributes({ ...form, description: movement.description })
	};
	const { retention } = movement;
	const refund =
		undefined === retention ? null : { concept: retention.concept, amount: -form.amount };
	const sign = INFLOW_CONCEPTS.includes(movement.concept) ? 1 : -1;
	return [
		null === refund ? [] : movementStatements(db, actor, { ...written, ...refund }),
		withFirstNote(db, actor, {
			movement: { ...written, concept: movement.concept, amount: sign * form.amount },
			note: form.notes
		})
	];
}

function parseLinked(actor: Actor, movement: LinkedMovement): LinkedForm | Refusal {
	const isInflow = INFLOW_CONCEPTS.includes(movement.concept);
	const schema = checkMethod(
		requiresAccount(isInflow, movement.concept),
		entryBase(actor).extend({ amount: amountSchema })
	);
	const form = schema.safeParse(movement.form);
	if (!form.success) {
		return invalid(form.error);
	}
	const { retention } = movement;
	if (undefined !== retention && form.data.amount > retention.available) {
		return messageRefusal(retention.message, 'amount');
	}
	return form.data;
}

export async function recordLinkedMovement(
	db: D1Database,
	movement: LinkedMovement,
	actor: Actor
): Promise<SaveResult<{ id: number }>> {
	const saved = await recordLinkedMovements(db, [movement], actor);
	return saved.ok ? { ok: true, id: saved.ids[0] } : saved;
}

export async function recordLinkedMovements(
	db: D1Database,
	movements: LinkedMovement[],
	actor: Actor
): Promise<SaveResult<{ ids: number[] }>> {
	const planned: [D1PreparedStatement[], D1PreparedStatement[]][] = [];
	for (const movement of movements) {
		const form = parseLinked(actor, movement);
		if ('ok' in form) {
			return form;
		}
		planned.push(linkedStatements(db, actor, { movement, form }));
	}
	const results = await db.batch(planned.flat(2));
	let firstResult = 0;
	const ids = planned.map(([refund, statements]) => {
		const id = results[firstResult + refund.length].meta.last_row_id;
		firstResult += refund.length + statements.length;
		return id;
	});
	return { ok: true, ids };
}

function outflowEntrySchema(actor: Actor, concept: CashConcept) {
	return checkMethod(requiresAccount(false, concept), entryBase(actor));
}

export function checkCashEntry(actor: Actor, concept: CashConcept, form: unknown): Refusal | null {
	const parsed = outflowEntrySchema(actor, concept).safeParse(form);
	return parsed.success ? null : invalid(parsed.error);
}

export function linkedOutflowStatements(
	db: D1Database,
	actor: Actor,
	linked: {
		form: unknown;
		concept: CashConcept;
		entity: { type: string; id: number };
		amount: number;
	}
): Refusal | D1PreparedStatement[] {
	const parsed = outflowEntrySchema(actor, linked.concept).safeParse(linked.form);
	if (!parsed.success) {
		return invalid(parsed.error);
	}
	const movement = {
		concept: linked.concept,
		payment_method: parsed.data.payment_method,
		amount: -linked.amount,
		movement_date: parsed.data.movement_date,
		entity_type: linked.entity.type,
		entity_id: linked.entity.id,
		attributes: toAttributes(parsed.data)
	};
	return withFirstNote(db, actor, { movement, note: parsed.data.notes });
}

export type ReceivableInstallments = {
	form: unknown;
	receivableId: number;
	payee: string;
	shares: { orderId: number; amount: number }[];
};

function installmentStatements(
	db: D1Database,
	actor: Actor,
	{ payment, form }: { payment: ReceivableInstallments; form: EntryForm }
): D1PreparedStatement[] {
	const attributes = {
		...toAttributes(form),
		receivable_id: payment.receivableId,
		receivable_payment: crypto.randomUUID()
	};
	const written = {
		concept: 'INSTALLMENT',
		payment_method: form.payment_method,
		movement_date: form.movement_date,
		entity_type: 'ORDER',
		payee: payment.payee,
		attributes
	} as const;
	return payment.shares.flatMap((share) =>
		withFirstNote(db, actor, {
			movement: { ...written, amount: share.amount, entity_id: share.orderId },
			note: form.notes
		})
	);
}

export async function recordReceivableInstallments(
	db: D1Database,
	payment: ReceivableInstallments,
	actor: Actor
): Promise<SaveResult<{ id: number }>> {
	const form = checkMethod(false, entryBase(actor)).safeParse(payment.form);
	if (!form.success) {
		return invalid(form.error);
	}
	const results = await db.batch(installmentStatements(db, actor, { payment, form: form.data }));
	return { ok: true, id: results[0].meta.last_row_id };
}

function offsetRefusal(movement: { isOffset: boolean; isCorrected: boolean }): string | null {
	if (movement.isOffset) {
		return 'Un movimiento contrario no se corrige: si el error fue la corrección, registra de nuevo el original.';
	}
	if (movement.isCorrected) {
		return 'Ese movimiento ya tiene su movimiento contrario.';
	}
	return null;
}

export async function getOffsetOriginal(
	db: D1Database,
	input: unknown,
	actor: Actor | null
): Promise<(MovementDetail & { paymentTotal: number }) | Refusal | null> {
	requireRole(actor, POLICIES.managesCash);
	const original = await findDetail(db, input);
	if (null === original) {
		return null;
	}
	const payment = await findPaymentMovements(db, original.id);
	const refusal = paymentOffsetRefusal(payment);
	if (null !== refusal) {
		return messageRefusal(refusal);
	}
	return { ...original, paymentTotal: sumAmounts(payment) };
}

type OriginalRow = {
	id: number;
	concept: CashConcept;
	amount: number;
	entity_type: string | null;
	entity_id: number | null;
	payee: string | null;
	reverses_id: number | null;
	attributes: string;
	receipt_number: number;
	corrected_by: number | null;
};

const ORIGINAL_COLUMNS = `id, concept, amount, entity_type, entity_id, payee, reverses_id, attributes, receipt_number,
	(select correction.id from cash_movements as correction where correction.reverses_id = cash_movements.id) as corrected_by`;

async function findPaymentMovements(db: D1Database, id: number): Promise<OriginalRow[]> {
	const movement = await db
		.prepare(`select ${ORIGINAL_COLUMNS} from cash_movements where id = ?`)
		.bind(id)
		.first<OriginalRow>();
	if (null === movement) {
		return [];
	}
	const key = readMovementAttributes(movement.attributes).receivable_payment;
	if (undefined === key) {
		return [movement];
	}
	const { results } = await db
		.prepare(
			`select ${ORIGINAL_COLUMNS} from cash_movements
			where json_extract(attributes, '$.receivable_payment') = ? and (reverses_id is null) = ?
			order by id`
		)
		.bind(key, Number(null === movement.reverses_id))
		.all<OriginalRow>();
	return results;
}

const PAYROLL_OFFSET_REFUSAL = 'Un pago de nómina se anula desde su liquidación';

function paymentOffsetRefusal(payment: OriginalRow[]): string | null {
	if (payment.some(({ concept }) => 'PAYROLL' === concept)) {
		return PAYROLL_OFFSET_REFUSAL;
	}
	return offsetRefusal({
		isOffset: payment.some((movement) => null !== movement.reverses_id),
		isCorrected: payment.some((movement) => null !== movement.corrected_by)
	});
}

function sumAmounts(movements: { amount: number }[]): number {
	return movements.reduce((total, movement) => total + movement.amount, 0);
}

function offsetSchema(actor: Actor, isInflow: boolean, original: OriginalRow) {
	const isStandalone = null === original.entity_type;
	return checkMethod(
		requiresAccount(isInflow, original.concept),
		entryBase(actor).extend(isStandalone ? partyShape(isInflow) : {})
	);
}

export async function recordOffset(
	db: D1Database,
	input: unknown,
	actor: Actor | null
): Promise<SaveResult<{ id: number }>> {
	requireRole(actor, POLICIES.managesCash);
	const id = z.coerce
		.number()
		.int()
		.positive()
		.safeParse((input as { reverses_id?: unknown })?.reverses_id);
	const payment = id.success ? await findPaymentMovements(db, id.data) : [];
	if (0 === payment.length) {
		return messageRefusal('Ese movimiento no existe.');
	}
	const refusal = paymentOffsetRefusal(payment);
	if (null !== refusal) {
		return messageRefusal(refusal);
	}
	const isInflow = payment[0].amount < 0;
	const form = offsetSchema(actor, isInflow, payment[0]).safeParse(input);
	if (!form.success) {
		return invalid(form.error);
	}
	const statements = payment.map((original) =>
		withFirstNote(db, actor, { movement: toOffset(original, form.data), note: form.data.notes })
	);
	const results = await db.batch(statements.flat());
	return { ok: true, id: results[0].meta.last_row_id };
}

function toOffset(
	original: OriginalRow,
	form: EntryForm & { description?: string; payee?: string }
): Movement {
	const { receivable_id, receivable_payment, holder_employee_id } = readMovementAttributes(
		original.attributes
	);
	return {
		concept: original.concept,
		payment_method: form.payment_method,
		amount: -original.amount,
		movement_date: form.movement_date,
		entity_type: original.entity_type,
		entity_id: original.entity_id,
		payee: form.payee ?? original.payee,
		reverses_id: original.id,
		attributes: { ...toAttributes(form), receivable_id, receivable_payment, holder_employee_id }
	};
}

export type LockedFields = Partial<Record<'movement_date' | 'payment_method' | 'amount', string>>;

type LockableField = keyof LockedFields;

const LOCKED_INPUTS: Record<LockableField, readonly (keyof TypedValues)[]> = {
	payment_method: ['payment_method', 'other_method', 'bank_account'],
	movement_date: ['movement_date'],
	amount: ['amount']
};

const OFFSET_LOCK =
	'Es un movimiento contrario: solo cambian la descripción y el nombre, para que el par siga sumando cero.';
const CORRECTED_LOCK =
	'Ya tiene su movimiento contrario: solo cambian la descripción y el nombre, para que el par siga sumando cero.';

const RETENTION_LOCK =
	'Se retuvo de lo que el pedido ya tenía, junto con su devolución: solo cambian la descripción y el nombre, para que el par siga sumando cero. Para corregirlo, registra el movimiento contrario.';

const PAYROLL_LOCK =
	'Un pago de nómina conserva el valor y la fecha de su liquidación: para cambiarlos, usa «Anular pago» en la liquidación.';
const HANDED_OVER_LOCK =
	'Ya pasó por una entrega o un cuadre del efectivo por entregar: solo cambian la descripción y el nombre. Para corregirlo, registra el movimiento contrario.';
const RECEIVABLE_LOCK =
	'Un pago de cuenta de cobro conserva sus valores, repartidos entre sus pedidos: para cambiarlos, registra el movimiento contrario.';

type EditLimits = {
	locked: LockedFields;
	conceptMoney: ConceptMoney | null;
	closedOn: string | null;
};

async function readEditLimits(db: D1Database, movement: MovementDetail): Promise<EditLimits> {
	const [conceptMoney, closedOn, retentionReason] = await Promise.all([
		readConceptMoney(db, movement),
		null === movement.holderEmployeeId ? null : findAnchorDate(db, movement.holderEmployeeId),
		retentionPairLock(db, movement)
	]);
	const limits = { conceptMoney, closedOn };
	const everyFieldReason =
		offsetPairLock(movement) ?? retentionReason ?? handedOverLock(movement, closedOn);
	if (null !== everyFieldReason) {
		return { locked: everyFieldLocked(everyFieldReason), ...limits };
	}
	return { locked: fixedValuesLock(movement), ...limits };
}

function handedOverLock(
	movement: Pick<MovementDetail, 'method' | 'movementDate'>,
	closedOn: string | null
): string | null {
	return isHandedOver(movement.method, movement.movementDate, closedOn) ? HANDED_OVER_LOCK : null;
}

function isHandedOver(method: PaymentMethod, date: string, closedOn: string | null): boolean {
	return null !== closedOn && 'CASH' === method && date <= closedOn;
}

async function readConceptMoney(
	db: D1Database,
	movement: Pick<MovementDetail, 'orderId' | 'concept' | 'amount'>
): Promise<ConceptMoney | null> {
	const concept = ORDER_PAYMENT_CONCEPTS.find((each) => each === movement.concept);
	if (null === movement.orderId || undefined === concept) {
		return null;
	}
	const figures = await readMoneyFigures(db, movement.orderId);
	if (null === figures) {
		return null;
	}
	const statement = buildMoneyStatement(withoutMovement(figures, { ...movement, concept }));
	return statement.concepts[concept];
}

function everyFieldLocked(reason: string): LockedFields {
	return { movement_date: reason, payment_method: reason, amount: reason };
}

function fixedValuesLock(movement: Pick<MovementDetail, 'concept' | 'receivableId'>): LockedFields {
	if ('PAYROLL' === movement.concept) {
		return { amount: PAYROLL_LOCK, movement_date: PAYROLL_LOCK };
	}
	return null === movement.receivableId ? {} : { amount: RECEIVABLE_LOCK };
}

function offsetPairLock(movement: Pick<MovementDetail, 'reverses' | 'reversedBy'>): string | null {
	if (null !== movement.reverses) {
		return OFFSET_LOCK;
	}
	return null === movement.reversedBy ? null : CORRECTED_LOCK;
}

export type PairHalf = {
	id: number;
	concept: CashConcept;
	amount: number;
	movementDate: string;
	method: PaymentMethod;
	otherMethod: string | null;
};

const RETAINED_REFUNDS: Partial<Record<CashConcept, readonly CashConcept[]>> = {
	DAMAGE_CHARGE: ['DEPOSIT_REFUND'],
	CANCELLATION_FEE: ['INSTALLMENT_REFUND', 'DEPOSIT_REFUND']
};

export function isRetentionPair(charge: PairHalf, refund: PairHalf | undefined): boolean {
	return (
		undefined !== refund &&
		0 < charge.amount &&
		true === RETAINED_REFUNDS[charge.concept]?.includes(refund.concept) &&
		isWrittenTogether(charge, refund)
	);
}

function isWrittenTogether(charge: PairHalf, refund: PairHalf): boolean {
	return (
		charge.id - 1 === refund.id &&
		charge.movementDate === refund.movementDate &&
		charge.method === refund.method &&
		charge.otherMethod === refund.otherMethod &&
		-charge.amount === refund.amount
	);
}

async function retentionPairLock(db: D1Database, movement: MovementDetail): Promise<string | null> {
	if (null === movement.orderId) {
		return null;
	}
	const { results } = await db
		.prepare(
			`select id, concept, amount, movement_date as movementDate, payment_method as method,
				json_extract(attributes, '$.other_method') as otherMethod
			from cash_movements where entity_type = 'ORDER' and entity_id = ? and id in (?, ?)`
		)
		.bind(movement.orderId, movement.id - 1, movement.id + 1)
		.all<PairHalf>();
	const previous = results.find((each) => each.id === movement.id - 1);
	const next = results.find((each) => each.id === movement.id + 1);
	const isPaired =
		isRetentionPair(movement, previous) || (undefined !== next && isRetentionPair(next, movement));
	return isPaired ? RETENTION_LOCK : null;
}

type TypedValues = {
	payment_method: PaymentMethod;
	other_method: string | undefined;
	bank_account: string | undefined;
	movement_date: string;
	amount: number;
};

function typedValuesOf(movement: MovementDetail): TypedValues {
	return {
		payment_method: movement.method,
		other_method: movement.otherMethod ?? undefined,
		bank_account: movement.bankAccount ?? undefined,
		movement_date: movement.movementDate,
		amount: typedAmount(movement)
	};
}

function typedAmount(movement: Pick<MovementDetail, 'amount'>): number {
	return Math.abs(movement.amount);
}

function withSignOf(movement: Pick<MovementDetail, 'amount'>, typed: number): number {
	return Math.sign(movement.amount) * typed;
}

function withLockedValues(
	input: Record<string, unknown>,
	{ movement, locked }: { movement: MovementDetail; locked: LockedFields }
): Record<string, unknown> {
	const current = typedValuesOf(movement);
	const filled = { ...input };
	const inputs = (Object.keys(locked) as LockableField[]).flatMap((field) => LOCKED_INPUTS[field]);
	for (const name of inputs) {
		filled[name] ??= undefined === current[name] ? undefined : String(current[name]);
	}
	return filled;
}

function editSchema(actor: Actor, movement: MovementDetail) {
	const isInflow = 0 < movement.amount;
	const isStandalone = STANDALONE_CONCEPTS.includes(movement.concept);
	return checkMethod(
		requiresAccount(isInflow, movement.concept),
		entryBase(actor).extend({
			amount: amountSchema,
			...(isStandalone ? partyShape(isInflow) : { description: optionalText, payee: optionalText }),
			reason: requiredText('Escribe el motivo')
		})
	);
}

type EditForm = z.infer<ReturnType<typeof editSchema>> & { description?: string; payee?: string };

function changedFields(form: EditForm, movement: MovementDetail): LockableField[] {
	const current = typedValuesOf(movement);
	const typed = { ...form, ...methodDetails(form) };
	return (Object.keys(LOCKED_INPUTS) as LockableField[]).filter((name) =>
		LOCKED_INPUTS[name].some((input) => typed[input] !== current[input])
	);
}

function lockedChange(
	changed: LockableField[],
	locked: LockedFields
): { field: LockableField; reason: string } | null {
	for (const field of changed) {
		const reason = locked[field];
		if (undefined !== reason) {
			return { field, reason };
		}
	}
	return null;
}

function handedOverChange(
	form: EditForm,
	{
		movement,
		closedOn,
		changed
	}: { movement: MovementDetail; closedOn: string | null; changed: LockableField[] }
): LockableField | null {
	const methods = [movement.method, form.payment_method];
	const dates = [movement.movementDate, form.movement_date];
	const isBehind = methods.some((method) =>
		dates.some((date) => isHandedOver(method, date, closedOn))
	);
	return isBehind ? (changed[0] ?? null) : null;
}

function methodDetails(form: EntryForm) {
	return {
		other_method: 'OTHER' === form.payment_method ? form.other_method : undefined,
		bank_account: isTransfer(form) ? form.bank_account : undefined
	};
}

function editedColumns(
	form: EditForm,
	{ movement, stored }: { movement: MovementDetail; stored: string }
) {
	const attributes = movementAttributesSchema.parse({
		...readMovementAttributes(stored),
		description: form.description,
		...methodDetails(form)
	});
	return {
		movement_date: form.movement_date,
		payment_method: form.payment_method,
		amount: withSignOf(movement, form.amount),
		payee: form.payee ?? null,
		attributes: JSON.stringify(attributes)
	};
}

function checkedEdit(
	posted: Record<string, unknown>,
	{ actor, movement, limits }: { actor: Actor; movement: MovementDetail; limits: EditLimits }
): SaveResult<{ form: EditForm }> {
	const { locked } = limits;
	const form = editSchema(actor, movement).safeParse(
		withLockedValues(posted, { movement, locked })
	);
	if (!form.success) {
		return invalid(form.error);
	}
	const changed = changedFields(form.data, movement);
	const change = lockedChange(changed, locked);
	if (null !== change) {
		return refusal(change.field, change.reason);
	}
	const handedOver = handedOverChange(form.data, { movement, closedOn: limits.closedOn, changed });
	if (null !== handedOver) {
		return refusal(handedOver, HANDED_OVER_LOCK);
	}
	const overLimit = overLimitMessage(form.data, { movement, limits });
	return null === overLimit ? { ok: true, form: form.data } : refusal('amount', overLimit);
}

function overLimitMessage(
	form: EditForm,
	{ movement, limits }: { movement: MovementDetail; limits: EditLimits }
): string | null {
	const { conceptMoney } = limits;
	const isChanged = form.amount !== typedAmount(movement);
	if (!isChanged || null === conceptMoney || null === conceptMoney.limit) {
		return null;
	}
	return form.amount > conceptMoney.limit ? conceptMoney.overLimitMessage : null;
}

type EditableColumns = {
	movement_date: string;
	payment_method: string;
	amount: number;
	payee: string | null;
	attributes: string;
};

async function editStatements(
	db: D1Database,
	actor: Actor,
	{ movement, form }: { movement: MovementDetail; form: EditForm }
): Promise<D1PreparedStatement[] | null> {
	const current = await db
		.prepare(
			'select movement_date, payment_method, amount, payee, attributes from cash_movements where id = ?'
		)
		.bind(movement.id)
		.first<EditableColumns>();
	if (null === current) {
		return null;
	}
	return auditedUpdate(db, {
		table: 'cash_movements',
		entityType: 'CASH_MOVEMENT',
		actor,
		id: movement.id,
		current,
		changes: editedColumns(form, { movement, stored: current.attributes }),
		jsonColumns: ['attributes']
	});
}

const MISSING_MOVEMENT = 'Ese movimiento no existe.';

export async function editMovement(
	db: D1Database,
	input: unknown,
	actor: Actor | null
): Promise<SaveResult<{ id: number }>> {
	requireRole(actor, POLICIES.editsMovements);
	const posted = z.record(z.string(), z.unknown()).catch({}).parse(input);
	const movement = await findDetail(db, posted.id);
	if (null === movement) {
		return messageRefusal(MISSING_MOVEMENT);
	}
	const limits = await readEditLimits(db, movement);
	const checked = checkedEdit(posted, { actor, movement, limits });
	if (!checked.ok) {
		return checked;
	}
	const update = await editStatements(db, actor, { movement, form: checked.form });
	if (null === update) {
		return messageRefusal(MISSING_MOVEMENT);
	}
	if (0 === update.length) {
		return messageRefusal('No cambiaste ningún campo.');
	}
	const note = { subject: 'CASH_MOVEMENT', id: movement.id, text: checked.form.reason } as const;
	await db.batch([...update, ...noteStatements(db, note, actor)]);
	return { ok: true, id: movement.id };
}

const cashBookFiltersSchema = z.object({
	from: optional(z.iso.date()),
	to: optional(z.iso.date()),
	concepts: z
		.preprocess(
			(value) =>
				[value ?? []].flat().flatMap((each) => ('string' === typeof each ? each.split(',') : [])),
			z.array(z.string())
		)
		.transform((values) => CASH_CONCEPTS.filter((concept) => values.includes(concept))),
	text: optional(z.string().trim().min(1)),
	method: z.enum(PAYMENT_METHODS).optional().catch(undefined),
	...sortFields(['date', 'concept', 'description', 'receipt', 'amount']),
	page: z.coerce.number().int().min(1).catch(1)
});

export type CashBookFilters = z.infer<typeof cashBookFiltersSchema> & { from: string; to: string };

export type CashBookEntry = {
	id: number;
	movementDate: string;
	concept: CashConcept;
	amount: number;
	method: PaymentMethod;
	orderId: number | null;
	receivableId: number | null;
	weekNumber: number | null;
	employeeName: string | null;
	payee: string | null;
	description: string | null;
	recordedBy: string;
	recordedAt: number;
	receiptNumber: number;
};

export type CashBookRow = CashBookEntry & {
	hasNotes: boolean;
	reversesReceipt: number | null;
	isReversed: boolean;
};

export type ConceptOption = { value: string; label: string };

export type ConceptField = { options: ConceptOption[]; selected: string };

function conceptField(concepts: CashConcept[], actor: Actor): ConceptField {
	const selected = concepts.join(',');
	const joined =
		1 < concepts.length
			? [{ value: selected, label: concepts.map((each) => CASH_CONCEPT_LABELS[each]).join(' + ') }]
			: [];
	const single = CASH_CONCEPTS.filter((concept) => readsConcept(actor, concept))
		.map((concept) => ({ value: concept, label: CASH_CONCEPT_LABELS[concept] }))
		.sort((left, right) => left.label.localeCompare(right.label, 'es'));
	return { options: [{ value: '', label: 'Todos' }, ...joined, ...single], selected };
}

export type CashBookTotals = { inflow: number; outflow: number; net: number };

function textClause(pattern: string): Clause {
	const columns = [
		'cash_movements.payee',
		"json_extract(cash_movements.attributes, '$.description')"
	];
	return {
		sql: columns.map((column) => `${column} like ? escape '\\'`).join(' or '),
		params: columns.map(() => pattern)
	};
}

function readableClause(actor: Actor): Clause | null {
	const hidden = CASH_CONCEPTS.filter((concept) => !readsConcept(actor, concept));
	return 0 === hidden.length
		? null
		: {
				sql: `cash_movements.concept not in (${hidden.map(() => '?').join(', ')})`,
				params: hidden
			};
}

const CLAUSES: ((filters: CashBookFilters, actor: Actor) => Clause | null)[] = [
	({ from, to }) => ({ sql: 'cash_movements.movement_date between ? and ?', params: [from, to] }),
	({ concepts }) =>
		0 === concepts.length
			? null
			: {
					sql: `cash_movements.concept in (${concepts.map(() => '?').join(', ')})`,
					params: concepts
				},
	({ text }) => (text ? textClause(containing(text)) : null),
	({ method }) => (method ? { sql: 'cash_movements.payment_method = ?', params: [method] } : null),
	(_, actor) => readableClause(actor)
];

function readsConcept(actor: Actor, concept: CashConcept): boolean {
	return 'PAYROLL' !== concept || hasAnyRole(actor, POLICIES.payroll);
}

function whereClause(filters: CashBookFilters, actor: Actor): Clause {
	const clauses = CLAUSES.map((clause) => clause(filters, actor)).filter(
		(clause) => null !== clause
	);
	return {
		sql: clauses.map((clause) => `(${clause.sql})`).join(' and '),
		params: clauses.flatMap((clause) => clause.params)
	};
}

type EntryRow = {
	id: number;
	movement_date: string;
	concept: CashConcept;
	amount: number;
	payment_method: PaymentMethod;
	payee: string | null;
	entity_type: string | null;
	entity_id: number | null;
	attributes: string;
	receipt_number: number;
	created_by: string;
	created_at: number;
	week_number: number | null;
	full_name: string | null;
};

function toEntry(row: EntryRow): CashBookEntry {
	const attributes = readMovementAttributes(row.attributes);
	return {
		id: row.id,
		movementDate: row.movement_date,
		concept: row.concept,
		amount: row.amount,
		method: row.payment_method,
		orderId: 'ORDER' === row.entity_type ? row.entity_id : null,
		receivableId: attributes.receivable_id ?? null,
		weekNumber: row.week_number,
		employeeName: row.full_name,
		payee: row.payee,
		description: attributes.description ?? null,
		recordedBy: row.created_by,
		recordedAt: row.created_at,
		receiptNumber: row.receipt_number
	};
}

const REVERSAL_AND_RECORDER_SQL = `(select original.receipt_number from cash_movements as original
		where original.id = cash_movements.reverses_id) as reverses_receipt,
	exists (select 1 from cash_movements as correction
		where correction.reverses_id = cash_movements.id) as is_reversed,
	(select recorder.full_name from users
		join employees on employees.id = users.employee_id
		join contacts as recorder on recorder.id = employees.contact_id
		where users.username = cash_movements.created_by) as recorder_name`;

type BookRowColumns = EntryRow & {
	has_notes: number;
	reverses_receipt: number | null;
	is_reversed: number;
	recorder_name: string | null;
};

function toBookRow(row: BookRowColumns): CashBookRow {
	return {
		...toEntry(row),
		hasNotes: 1 === row.has_notes,
		reversesReceipt: row.reverses_receipt,
		isReversed: 1 === row.is_reversed,
		recordedBy: 'system' === row.created_by ? 'Sistema' : (row.recorder_name ?? row.created_by)
	};
}

const CONCEPT_RANK_SQL = `case cash_movements.concept ${CASH_CONCEPTS.toSorted((left, right) =>
	CASH_CONCEPT_LABELS[left].localeCompare(CASH_CONCEPT_LABELS[right], 'es')
)
	.map((concept, rank) => `when '${concept}' then ${rank}`)
	.join(' ')} end`;

const BOOK_SORTS = {
	columns: {
		date: 'cash_movements.movement_date',
		concept: CONCEPT_RANK_SQL,
		description: "json_extract(cash_movements.attributes, '$.description') collate nocase",
		receipt: 'cash_movements.receipt_number',
		amount: 'cash_movements.amount'
	},
	latestFirst: 'date',
	idSql: 'cash_movements.id'
} as const;

async function listEntries(
	db: D1Database,
	query: { where: Clause; filters: CashBookFilters; offset: number }
): Promise<CashBookRow[]> {
	const { where, filters, offset } = query;
	const { results } = await db
		.prepare(
			`select cash_movements.id, cash_movements.movement_date, cash_movements.concept, cash_movements.amount,
				cash_movements.payment_method, cash_movements.payee, cash_movements.entity_type,
				cash_movements.entity_id, cash_movements.attributes,
				cash_movements.receipt_number, cash_movements.created_by, cash_movements.created_at,
				payroll_runs.week_number, contacts.full_name,
				${hasNotesSql('CASH_MOVEMENT')} as has_notes,
				${REVERSAL_AND_RECORDER_SQL}
			from cash_movements
			left join payroll_runs on cash_movements.entity_type = 'PAYROLL_RUN' and payroll_runs.id = cash_movements.entity_id
			left join employees on employees.id = payroll_runs.employee_id
			left join contacts on contacts.id = employees.contact_id
			where ${where.sql}
			order by ${orderBySql(filters, BOOK_SORTS)}
			limit ? offset ?`
		)
		.bind(...where.params, PAGE_SIZE, offset)
		.all<BookRowColumns>();
	return results.map(toBookRow);
}

async function sumTotals(
	db: D1Database,
	where: Clause
): Promise<CashBookTotals & { total: number }> {
	const totals = await db
		.prepare(
			`select count(*) as total, coalesce(sum(max(amount, 0)), 0) as inflow,
				coalesce(-sum(min(amount, 0)), 0) as outflow, coalesce(sum(amount), 0) as net
			from cash_movements where ${where.sql}`
		)
		.bind(...where.params)
		.first<CashBookTotals & { total: number }>();
	return totals!;
}

export type ReceiptReference = { amount: number; receiptNumber: number };

export type MovementDetail = CashBookEntry & {
	otherMethod: string | null;
	bankAccount: string | null;
	reverses: ReceiptReference | null;
	reversedBy: ReceiptReference | null;
	settlement: { runId: number; employeeId: number; periodStart: string } | null;
	holderEmployeeId: number | null;
};

type DetailRow = Omit<EntryRow, 'full_name'> & {
	employee_snapshot: string | null;
	employee_id: number | null;
	period_start: string | null;
	run_id: number | null;
	original_amount: number | null;
	original_receipt_number: number | null;
	correction_amount: number | null;
	correction_receipt_number: number | null;
};

const snapshotNameSchema = z.object({ full_name: z.string() });

function toReference(amount: number | null, receiptNumber: number | null): ReceiptReference | null {
	return null === amount || null === receiptNumber ? null : { amount, receiptNumber };
}

function toSettlement(row: DetailRow): MovementDetail['settlement'] {
	return null === row.employee_id || null === row.period_start || null === row.run_id
		? null
		: { runId: row.run_id, employeeId: row.employee_id, periodStart: row.period_start };
}

function toDetail(row: DetailRow): MovementDetail {
	const attributes = readMovementAttributes(row.attributes);
	const snapshot = row.employee_snapshot ? JSON.parse(row.employee_snapshot) : null;
	return {
		...toEntry({ ...row, full_name: null }),
		employeeName: snapshot ? snapshotNameSchema.parse(snapshot).full_name : null,
		otherMethod: attributes.other_method ?? null,
		bankAccount: attributes.bank_account ?? null,
		reverses: toReference(row.original_amount, row.original_receipt_number),
		reversedBy: toReference(row.correction_amount, row.correction_receipt_number),
		holderEmployeeId: attributes.holder_employee_id ?? null,
		settlement: toSettlement(row)
	};
}

type LastEdit = { by: string; at: number };

export type MovementScreen = MovementDetail & {
	allows: { edit: string | null; offset: string | null; print: string | null };
	lockedFields: LockedFields;
	edited: LastEdit | null;
	notes: Note[];
};

export async function getMovement(
	db: D1Database,
	input: unknown,
	actor: Actor | null
): Promise<MovementScreen | null> {
	requireRole(actor, POLICIES.readsCashBook);
	const movement = await findDetail(db, input);
	if (null === movement || !readsConcept(actor, movement.concept)) {
		return null;
	}
	const [limits, edited, notes] = await Promise.all([
		readEditLimits(db, movement),
		findLastEdit(db, movement.id),
		readNotes(db, { subject: 'CASH_MOVEMENT', id: movement.id }, actor)
	]);
	return {
		...movement,
		allows: movementAllows(movement, actor),
		lockedFields: limits.locked,
		edited,
		notes
	};
}

const PAYROLL_RECEIPT = 'El comprobante de un pago de nómina es su colilla en Nómina.';

function printRefusal({ concept }: Pick<MovementDetail, 'concept'>): string | null {
	return 'PAYROLL' === concept ? PAYROLL_RECEIPT : null;
}

function movementAllows(movement: MovementDetail, actor: Actor): MovementScreen['allows'] {
	const offset =
		'PAYROLL' === movement.concept
			? PAYROLL_OFFSET_REFUSAL
			: offsetRefusal({
					isOffset: null !== movement.reverses,
					isCorrected: null !== movement.reversedBy
				});
	return {
		edit: refusedFor(actor, POLICIES.editsMovements, null),
		offset: refusedFor(actor, POLICIES.managesCash, offset),
		print: refusedFor(actor, receiptPolicy(movement), printRefusal(movement))
	};
}

async function findLastEdit(db: D1Database, id: number): Promise<LastEdit | null> {
	const event = await db
		.prepare(
			`select actor_username as by, created_at as at from events
			where entity_type = 'CASH_MOVEMENT' and entity_id = ? and action = 'EDITED'
			order by id desc limit 1`
		)
		.bind(id)
		.first<LastEdit>();
	return event ?? null;
}

async function findDetail(db: D1Database, input: unknown): Promise<MovementDetail | null> {
	const id = z.coerce.number().int().positive().safeParse(input);
	if (!id.success) {
		return null;
	}
	const row = await db
		.prepare(
			`select cash_movements.*, payroll_runs.week_number, payroll_runs.employee_snapshot,
				payroll_runs.employee_id, payroll_runs.period_start, payroll_runs.id as run_id,
				original.amount as original_amount, original.receipt_number as original_receipt_number,
				correction.amount as correction_amount, correction.receipt_number as correction_receipt_number
			from cash_movements
			left join payroll_runs on cash_movements.entity_type = 'PAYROLL_RUN' and payroll_runs.id = cash_movements.entity_id
			left join cash_movements as original on original.id = cash_movements.reverses_id
			left join cash_movements as correction on correction.reverses_id = cash_movements.id
			where cash_movements.id = ?`
		)
		.bind(id.data)
		.first<DetailRow>();
	return null === row ? null : toDetail(row);
}

export type ReceiptLine = { id: number; orderId: number; receiptNumber: number; amount: number };

export async function getReceipt(
	db: D1Database,
	input: unknown,
	actor: Actor | null
): Promise<{
	movement: MovementDetail;
	company: CompanySettings;
	payment: { lines: ReceiptLine[]; total: number } | null;
} | null> {
	requireRole(actor, POLICIES.paymentReceipts);
	const [movement, company] = await Promise.all([
		findDetail(db, input),
		readSettings(db, COMPANY_SETTINGS)
	]);
	if (null === movement || 'PAYROLL' === movement.concept) {
		return null;
	}
	requireRole(actor, receiptPolicy(movement));
	const payment = null === movement.receivableId ? null : await findReceiptLines(db, movement.id);
	return { movement, company, payment };
}

function receiptPolicy(movement: MovementDetail): readonly Role[] {
	return null === movement.orderId && null === movement.receivableId
		? POLICIES.managesCash
		: POLICIES.paymentReceipts;
}

async function findReceiptLines(
	db: D1Database,
	id: number
): Promise<{ lines: ReceiptLine[]; total: number }> {
	const lines = (await findPaymentMovements(db, id)).map((line) => ({
		id: line.id,
		orderId: Number(line.entity_id),
		receiptNumber: line.receipt_number,
		amount: line.amount
	}));
	return { lines, total: sumAmounts(lines) };
}

export type CashBook = {
	filters: CashBookFilters;
	entries: CashBookRow[];
	hasRecords: boolean;
	total: number;
	pageCount: number;
	totals: CashBookTotals | null;
	conceptField: ConceptField;
};

async function hasReadableMovements(db: D1Database, actor: Actor): Promise<boolean> {
	const readable = readableClause(actor) ?? { sql: '1', params: [] };
	const found = await db
		.prepare(`select exists (select 1 from cash_movements where ${readable.sql}) as found`)
		.bind(...readable.params)
		.first<{ found: number }>();
	return 1 === found?.found;
}

export async function getCashBook(
	db: D1Database,
	input: unknown,
	actor: Actor | null
): Promise<CashBook> {
	requireRole(actor, POLICIES.readsCashBook);
	const month = getMonthRange(getTodaysDate());
	const parsed = cashBookFiltersSchema.parse(input ?? {});
	const filters = {
		...parsed,
		concepts: parsed.concepts.filter((concept) => readsConcept(actor, concept)),
		from: parsed.from ?? month.start,
		to: parsed.to ?? month.end
	};
	const where = whereClause(filters, actor);
	const { total, ...totals } = await sumTotals(db, where);
	const { page, pageCount, offset } = paginate(total, filters.page, PAGE_SIZE);
	return {
		filters: { ...filters, page },
		entries: await listEntries(db, { where, filters, offset }),
		hasRecords: await hasReadableMovements(db, actor),
		total,
		pageCount,
		totals: hasAnyRole(actor, POLICIES.cashBookTotals) ? totals : null,
		conceptField: conceptField(filters.concepts, actor)
	};
}
