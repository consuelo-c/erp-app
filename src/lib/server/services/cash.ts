// Caja: every peso in or out. Movements are never deleted. A typo in «Fecha», method, amount,
// description or payee is fixed in place by `editMovement`, the only edit, within its limits; any
// other mistake is offset by another movement with the same concept and link, the opposite sign and
// `reverses_id`.

import { z } from 'zod';
import { getMonthRange, getTodaysDate } from '$lib/datetime';
import { ORDER_INFLOWS, ORDER_PAYMENT_CONCEPTS, requiresAccount } from '$lib/orders';
import { CASH_CONCEPT_LABELS } from '$lib/labels';
import { parsePesos } from '$lib/payroll';
import { hasCashTab, POLICIES, type Role } from '$lib/roles';
import { hasAnyRole, refusedFor, requireRole, rolesSchema, type Actor } from '../actor';
import { auditedInsert, auditedUpdate } from '../audit';
import { containing, optional } from '../query';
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

/** The concepts whose money comes in: every other one goes out. An offset flips the sign. */
const INFLOW_CONCEPTS: readonly CashConcept[] = [...ORDER_INFLOWS, 'OTHER_INCOME'];

export const PAYMENT_METHODS = ['CASH', 'TRANSFER', 'OTHER'] as const;

export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

/** What a «Salida» recorded in Caja is for: each one its own line in the profit and loss. */
export const EXPENSE_CONCEPTS = [
	'TRANSPORT_EXPENSE',
	'SUPPLIES_EXPENSE',
	'RENT',
	'OTHER_EXPENSE'
] as const satisfies readonly CashConcept[];

// A standalone movement has no order or settlement to say what it was: its description does,
// printed as the receipt's «Concepto».
const STANDALONE_CONCEPTS: readonly CashConcept[] = ['OTHER_INCOME', ...EXPENSE_CONCEPTS];

// SQLite validates nothing: a movement's JSON is checked on write and on read.
export const movementAttributesSchema = z.object({
	description: z.string().min(1).optional(),
	bank_account: z.string().min(1).optional(),
	other_method: z.string().min(1).optional(),
	/** The employee whose Efectivo por entregar paid a cash expense: it comes off their tab. */
	paid_by_employee_id: z.number().int().positive().optional(),
	/**
	 * Whose tab the movement is on, fixed when it's recorded (`movementStatements`): absent, it's on
	 * no tab, the drawer's.
	 */
	holder_employee_id: z.number().int().positive().optional(),
	/** The cuenta de cobro whose payment an order's INSTALLMENT is part of. */
	receivable_id: z.number().int().positive().optional(),
	/** The key the movements of one cuenta payment share. */
	receivable_payment: z.string().min(1).optional()
});

/** A movement's `attributes` column, checked. */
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

// Recibo de caja (+) and comprobante de egreso (−) are numbered apart, each its sign's highest
// plus one, worked out by the INSERT itself: one statement is atomic in D1, so there's no
// transaction and no separate read. The unique index on (sign, receipt_number) is the backstop.
const NEXT_RECEIPT_NUMBER =
	'select coalesce(max(receipt_number), 0) + 1 from cash_movements where (amount > 0) = ?';

/**
 * The only way into `cash_movements`, for every module: the numbered insert and its `CREATED`
 * event, for the caller's `db.batch()`. The event must run right after the insert.
 */
export function movementStatements(
	db: D1Database,
	actor: Actor,
	movement: Movement
): D1PreparedStatement[] {
	const { attributes, ...columns } = movementSchema.parse(movement);
	const isInflow = Number(0 < columns.amount);
	const holder = { holder_employee_id: holderOf(actor, { ...columns, attributes }) };
	return auditedInsert(db, {
		table: 'cash_movements',
		entityType: 'CASH_MOVEMENT',
		actor,
		values: { ...columns, attributes: JSON.stringify({ ...attributes, ...holder }) },
		computed: { receipt_number: { sql: NEXT_RECEIPT_NUMBER, params: [isInflow] } }
	});
}

/**
 * Whose tab a movement is on, the rule every reader of Efectivo por entregar shares: the employee
 * «Pagado por» names, else the recorder's employee; a login with no employee holds no tab. An offset
 * (only the manager records one) keeps its original's, so correcting a mistake corrects the same tab.
 * A person, not a login: a login reassigned to a new hire leaves the money with whoever took it.
 */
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

// Typed positive, the sign comes from Tipo. The receipt writes it in words up to 999.999.999.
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

// What a standalone movement says about itself: no order or settlement says it for it.
function partyShape(isInflow: boolean) {
	return {
		description: requiredText('Escribe la descripción'),
		payee: requiredText(isInflow ? 'Escribe de quién se recibió' : 'Escribe a quién se le pagó')
	};
}

// «Fecha» starts empty on every entry form, so whoever records the money types the day it moved;
// the server holds a forged or stale post to the same rule. Compared as text: ISO dates sort.
const DATE_MESSAGE = 'Escribe la fecha';
const typedDateSchema = z
	.string(DATE_MESSAGE)
	.pipe(z.iso.date(DATE_MESSAGE))
	.refine((date) => date <= getTodaysDate(), 'La fecha no puede ser futura');

// The movement entry tab, every field as text; each form extends it.
const entryBase = z.object({
	payment_method: z.enum(PAYMENT_METHODS, 'Escoge el método'),
	other_method: optionalText,
	bank_account: optionalText,
	movement_date: typedDateSchema,
	// The «Nota»: the movement's first nota, never part of its attributes; a cuenta de cobro's
	// payment writes it on each of its movements.
	notes: optionalText
});

type EntryForm = z.infer<typeof entryBase>;

// «Otro» says which method; a transfer that requires it names the account it was paid to.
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

// Only the keys the method uses: which one «Otro» was, and a transfer's bank or account.
function toAttributes(
	form: EntryForm & { description?: string; paid_by_employee_id?: number }
): Movement['attributes'] {
	return {
		description: form.description,
		...methodDetails(form),
		paid_by_employee_id: form.paid_by_employee_id
	};
}

// The movement and its «Nota», one batch: the nota right after the movement's statements.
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

// «Pagado por» posts the employee's id; '' is «La caja».
const paidBySchema = z.preprocess(
	(value) => ('' === value ? undefined : value),
	z.coerce.number().int().positive().optional()
);

// «Entrada» is always an `OTHER_INCOME`, and cash coming in comes out of nobody's pocket: it
// takes no «Pagado por».
const inflowSchema = checkMethod(
	false,
	entryBase.extend({
		concept: z.literal('OTHER_INCOME', CONCEPT_MESSAGE).default('OTHER_INCOME'),
		...partyShape(true),
		amount: amountSchema,
		paid_by_employee_id: paidBySchema
	})
).refine((form) => undefined === form.paid_by_employee_id, {
	path: ['paid_by_employee_id'],
	message: PAID_BY_MESSAGE
});

// «Salida» picks its expense concept, «Otro egreso» unless told otherwise. «Pagado por»: only
// cash going out can come out of what an employee holds; empty is «La caja».
const outflowSchema = checkMethod(
	true,
	entryBase.extend({
		concept: z.enum(EXPENSE_CONCEPTS, CONCEPT_MESSAGE).default('OTHER_EXPENSE'),
		...partyShape(false),
		amount: amountSchema,
		paid_by_employee_id: paidBySchema
	})
).refine((form) => undefined === form.paid_by_employee_id || 'CASH' === form.payment_method, {
	path: ['paid_by_employee_id'],
	message: PAID_BY_MESSAGE
});

/**
 * Whether the employee has an Efectivo por entregar: their login takes cash and isn't the drawer.
 * One whose login went to a new hire keeps theirs, to hand in what they still hold.
 */
export async function employeeHasTab(db: D1Database, employeeId: number): Promise<boolean> {
	const row = await db
		.prepare(
			`select users.roles from employees left join users on users.employee_id = employees.id
			where employees.id = ?`
		)
		.bind(employeeId)
		.first<{ roles: string | null }>();
	return null !== row && (null === row.roles || hasCashTab(parseRoles(row.roles)));
}

/** A login's `roles` column, checked. */
export function parseRoles(json: string): Role[] {
	return rolesSchema.parse(JSON.parse(json));
}

/** Whether «Pagado por» names someone who holds cash for the company: the drawer doesn't. */
async function isPaidByValid(db: D1Database, paidBy: number | undefined): Promise<boolean> {
	return undefined === paidBy || (await employeeHasTab(db, paidBy));
}

/**
 * Records a movement no other module does: «Entrada» is an `OTHER_INCOME`, «Salida» one of the
 * expense concepts. Returns the new movement's id, for its detail.
 */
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
	const form = (isInflow ? inflowSchema : outflowSchema).safeParse(input);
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

/** A movement another module links: its concept, its link and who it's with come from the caller. */
export type LinkedMovement = {
	/** Method, amount, date and notes, as the entry form posts them. */
	form: unknown;
	concept: CashConcept;
	entityType: string;
	entityId: number;
	payee: string;
	/** What the movement is for, when its link doesn't say it: a damage charge's. */
	description?: string;
	/**
	 * Money already in the cash book, relabelled: a refund of the same amount from `concept`,
	 * written first in the same batch and on the same date, so the pair nets to 0. Refused above
	 * `available`, what that side holds.
	 */
	retention?: { concept: CashConcept; available: number; message: string };
};

type LinkedForm = EntryForm & { amount: number };

// The movement's statements, its retention's refund first: `[refund, movement]`, the movement
// followed by its «Nota».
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

/** Records a linked movement as typed: Valor positive, the sign from the concept. */
export async function recordLinkedMovement(
	db: D1Database,
	movement: LinkedMovement,
	actor: Actor
): Promise<SaveResult<{ id: number }>> {
	const isInflow = INFLOW_CONCEPTS.includes(movement.concept);
	const schema = checkMethod(
		requiresAccount(isInflow, movement.concept),
		entryBase.extend({ amount: amountSchema })
	);
	const form = schema.safeParse(movement.form);
	if (!form.success) {
		return invalid(form.error);
	}
	const { retention } = movement;
	if (undefined !== retention && form.data.amount > retention.available) {
		return messageRefusal(retention.message, 'amount');
	}
	const [refund, statements] = linkedStatements(db, actor, { movement, form: form.data });
	const results = await db.batch([...refund, ...statements]);
	return { ok: true, id: results[refund.length].meta.last_row_id };
}

/** A cuenta de cobro's payment: what each of its orders takes, and what the cuenta is. */
export type ReceivableInstallments = {
	/** Method, date and notes, as the entry form posts them; the amount was checked by the caller. */
	form: unknown;
	receivableId: number;
	payee: string;
	shares: { orderId: number; amount: number }[];
};

// Each order's INSTALLMENT followed by its «Nota»: the cuenta, the shared key and the nota on each.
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

/**
 * Records a cuenta de cobro's payment as one INSTALLMENT per order, in one batch: each carries the
 * cuenta and a key the payment's movements share. Returns the first movement's id.
 */
export async function recordReceivableInstallments(
	db: D1Database,
	payment: ReceivableInstallments,
	actor: Actor
): Promise<SaveResult<{ id: number }>> {
	const form = checkMethod(false, entryBase).safeParse(payment.form);
	if (!form.success) {
		return invalid(form.error);
	}
	const results = await db.batch(installmentStatements(db, actor, { payment, form: form.data }));
	return { ok: true, id: results[0].meta.last_row_id };
}

/** Why a movement can't be offset, or null when it can: once, and never a correction itself. */
function offsetRefusal(movement: { isOffset: boolean; isCorrected: boolean }): string | null {
	if (movement.isOffset) {
		return 'Un movimiento contrario no se corrige: si el error fue la corrección, registra de nuevo el original.';
	}
	if (movement.isCorrected) {
		return 'Ese movimiento ya tiene su movimiento contrario.';
	}
	return null;
}

/**
 * The movement `?corrige=` names, to pre-fill its offsetting movement, with the total its correction
 * offsets: a cuenta de cobro's whole payment. Null when there's none, a refusal when it can't be
 * offset.
 */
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

/**
 * The movements of the payment `id` is part of, by id: a cuenta de cobro's payment is one movement
 * per order, sharing `receivable_payment`, and so are its offsets; any other movement stands alone.
 * Empty when there's no such movement.
 */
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
	// The payment and its offsets share the key: the side `id` is on is the payment.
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

/** Why a payment can't be offset, or null when it can: as a whole, once, and never a correction. */
function paymentOffsetRefusal(payment: OriginalRow[]): string | null {
	return offsetRefusal({
		isOffset: payment.some((movement) => null !== movement.reverses_id),
		isCorrected: payment.some((movement) => null !== movement.corrected_by)
	});
}

function sumAmounts(movements: { amount: number }[]): number {
	return movements.reduce((total, movement) => total + movement.amount, 0);
}

// A standalone movement's correction says again what it was and who it was with; a linked one
// keeps its order's or settlement's.
function offsetSchema(isInflow: boolean, original: OriginalRow) {
	const isStandalone = null === original.entity_type;
	return checkMethod(
		requiresAccount(isInflow, original.concept),
		entryBase.extend(isStandalone ? partyShape(isInflow) : {})
	);
}

/**
 * Records the offsetting movement of `reverses_id`: its concept and link, the opposite amount, and
 * `reverses_id` pointing to it. The rest is the manager's, as in the entry tab. A movement is offset
 * once, a correction never; a PAYROLL one's settlement stays PAID, as it was. A cuenta de cobro's
 * payment is offset whole, one batch, so the cuenta never ends half-paid: the first offset's id.
 */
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
	const form = offsetSchema(isInflow, payment[0]).safeParse(input);
	if (!form.success) {
		return invalid(form.error);
	}
	const statements = payment.map((original) =>
		withFirstNote(db, actor, { movement: toOffset(original, form.data), note: form.data.notes })
	);
	// ponytail: two corrections racing past the check: the UNIQUE on reverses_id rejects the second as a 500.
	const results = await db.batch(statements.flat());
	return { ok: true, id: results[0].meta.last_row_id };
}

// The offset keeps the cuenta de cobro's link, so it lands in the cuenta's groups as its original.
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

/** The fields an edit may lock on a movement, each with why: its text (description, payee) never is. */
export type LockedFields = Partial<Record<'movement_date' | 'payment_method' | 'amount', string>>;

type LockableField = keyof LockedFields;

// A method is its kind plus which «Otro» or which bank: one locked field, three posted ones. A
// refusal marks the first changed field in this order.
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
	'Un pago de nómina conserva el valor de su liquidación: para cambiarlo, registra el movimiento contrario.';
const HANDED_OVER_LOCK =
	'Ya pasó por una entrega o un cuadre del efectivo por entregar: solo cambian la descripción y el nombre. Para corregirlo, registra el movimiento contrario.';
const RECEIVABLE_LOCK =
	'Un pago de cuenta de cobro conserva sus valores, repartidos entre sus pedidos: para cambiarlos, registra el movimiento contrario.';

/** What an edit of a movement is held to, read once for `editMovement` and `getMovement`. */
type EditLimits = {
	locked: LockedFields;
	/** On an order's movement, its concept in the statement with the movement taken out. */
	conceptMoney: ConceptMoney | null;
	/** The day of its holder's latest entrega given or cuadre: their envelope's start. */
	closedOn: string | null;
};

/**
 * The one rule for what an edit can't change on a movement: `editMovement` refuses with it and
 * `getMovement` hands it to the screen and the form. An offset pair and a retention pair stay on
 * the same footing; a payroll payment matches its settlement and a cuenta de cobro's payment its
 * one total. An order's movement's new amount is held to its concept's limit (`overLimitMessage`), not to the statement's
 * refusals: those are for new entries.
 */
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
	const amountReason = fixedAmountLock(movement);
	return { locked: null === amountReason ? {} : { amount: amountReason }, ...limits };
}

/**
 * A movement on its holder's tab dated on or before their latest entrega or cuadre: their envelope
 * counts by date after it, so its amount, method or date would change «Tiene» after the cash was
 * handed over or counted.
 */
function handedOverLock(
	movement: Pick<MovementDetail, 'method' | 'movementDate'>,
	closedOn: string | null
): string | null {
	return isHandedOver(movement.method, movement.movementDate, closedOn) ? HANDED_OVER_LOCK : null;
}

// The one rule: cash dated on or before the holder's latest entrega or cuadre.
function isHandedOver(method: PaymentMethod, date: string, closedOn: string | null): boolean {
	return null !== closedOn && 'CASH' === method && date <= closedOn;
}

// The order's statement as if the movement had never been recorded: what its new amount is held to.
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

function fixedAmountLock(
	movement: Pick<MovementDetail, 'concept' | 'receivableId'>
): string | null {
	if ('PAYROLL' === movement.concept) {
		return PAYROLL_LOCK;
	}
	return null === movement.receivableId ? null : RECEIVABLE_LOCK;
}

function offsetPairLock(movement: Pick<MovementDetail, 'reverses' | 'reversedBy'>): string | null {
	if (null !== movement.reverses) {
		return OFFSET_LOCK;
	}
	return null === movement.reversedBy ? null : CORRECTED_LOCK;
}

/** One half of a pair `linkedStatements` may write: what tells a retention pair apart. */
export type PairHalf = {
	id: number;
	concept: CashConcept;
	amount: number;
	movementDate: string;
	method: PaymentMethod;
	otherMethod: string | null;
};

// The charges kept from what an order holds, each with the refunds it's paired with.
const RETAINED_REFUNDS: Partial<Record<CashConcept, readonly CashConcept[]>> = {
	DAMAGE_CHARGE: ['DEPOSIT_REFUND'],
	CANCELLATION_FEE: ['INSTALLMENT_REFUND', 'DEPOSIT_REFUND']
};

/**
 * Whether `refund` is the one `linkedStatements` wrote with `charge`, kept from what the order
 * holds: the same batch writes it right before, on its date and method, for the opposite amount.
 * Both halves must be the same order's.
 */
export function isRetentionPair(charge: PairHalf, refund: PairHalf | undefined): boolean {
	return (
		undefined !== refund &&
		0 < charge.amount &&
		true === RETAINED_REFUNDS[charge.concept]?.includes(refund.concept) &&
		isWrittenTogether(charge, refund)
	);
}

// Adjacent, on one date and method, cancelling to zero.
function isWrittenTogether(charge: PairHalf, refund: PairHalf): boolean {
	return (
		charge.id - 1 === refund.id &&
		charge.movementDate === refund.movementDate &&
		charge.method === refund.method &&
		charge.otherMethod === refund.otherMethod &&
		-charge.amount === refund.amount
	);
}

/**
 * A charge kept from what the order holds and its refund: editing one half's amount, date or method
 * would book money that never moved, or put it on someone's tab.
 */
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

// The method, date and amount as the form types them: what a locked field must still read.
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

// An amount as typed, always positive; stored, it takes the movement's sign.
function typedAmount(movement: Pick<MovementDetail, 'amount'>): number {
	return Math.abs(movement.amount);
}

function withSignOf(movement: Pick<MovementDetail, 'amount'>, typed: number): number {
	return Math.sign(movement.amount) * typed;
}

// The form posts no disabled field: a locked one reads as it is.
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

// Every field as entry types it, the amount positive; a standalone movement keeps its description
// and payee, a linked one may leave them blank.
function editSchema(movement: MovementDetail) {
	const isInflow = 0 < movement.amount;
	const isStandalone = STANDALONE_CONCEPTS.includes(movement.concept);
	return checkMethod(
		requiresAccount(isInflow, movement.concept),
		entryBase.extend({
			amount: amountSchema,
			...(isStandalone ? partyShape(isInflow) : { description: optionalText, payee: optionalText }),
			reason: requiredText('Escribe el motivo')
		})
	);
}

type EditForm = z.infer<ReturnType<typeof editSchema>> & { description?: string; payee?: string };

// The lockable fields the form changes, in `LOCKED_INPUTS`' order.
function changedFields(form: EditForm, movement: MovementDetail): LockableField[] {
	const current = typedValuesOf(movement);
	const typed = { ...form, ...methodDetails(form) };
	return (Object.keys(LOCKED_INPUTS) as LockableField[]).filter((name) =>
		LOCKED_INPUTS[name].some((input) => typed[input] !== current[input])
	);
}

// The first locked field the form changes, with its reason; null when it changes none.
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

// The new date or method that would put the movement behind its holder's entrega or cuadre: on the
// tab before or after the edit, with either date on or before it. Its text never counts.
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

// Only the detail the method uses: which «Otro» it was, a transfer's bank or account.
function methodDetails(form: EntryForm) {
	return {
		other_method: 'OTHER' === form.payment_method ? form.other_method : undefined,
		bank_account: isTransfer(form) ? form.bank_account : undefined
	};
}

// The columns an edit writes. Concept, direction, link, `reverses_id`, the receipt number and the
// attributes' links are never among them: the amount takes the original's sign.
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

// The posted form, its locked fields filled in, refused when it breaks a lock or a limit.
function checkedEdit(
	posted: Record<string, unknown>,
	{ movement, limits }: { movement: MovementDetail; limits: EditLimits }
): SaveResult<{ form: EditForm }> {
	const { locked } = limits;
	const form = editSchema(movement).safeParse(withLockedValues(posted, { movement, locked }));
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

// Pago only warns over most limits; an edit refuses over every one, so that it never overpays or
// over-refunds. An amount left as it was is never held to it.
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

// The row and its `EDITED` event, only the changed columns: none when nothing changed, null when
// the row is gone.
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

/**
 * Fixes a typo on a recorded movement in place: «Fecha», method, amount, description and payee,
 * within its locks. The «Motivo» is a nota on the movement, in the same batch as the row and its
 * `EDITED` event; an edit that changes nothing is refused.
 */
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
	const checked = checkedEdit(posted, { movement, limits });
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

// A key the book no longer filters by, remembered or bookmarked, is dropped, not refused.
const cashBookFiltersSchema = z.object({
	from: optional(z.iso.date()),
	to: optional(z.iso.date()),
	// «Concepto»: one `?concepto=`, comma-separated, as a profit-and-loss line sums more than one;
	// the old repeated form still read.
	concepts: z
		.preprocess(
			(value) =>
				[value ?? []].flat().flatMap((each) => ('string' === typeof each ? each.split(',') : [])),
			z.array(z.string())
		)
		.transform((values) => CASH_CONCEPTS.filter((concept) => values.includes(concept))),
	text: optional(z.string().trim().min(1))
});

/** What the cash book is narrowed by; the period always has both ends, this month by default. */
export type CashBookFilters = z.infer<typeof cashBookFiltersSchema> & { from: string; to: string };

export type CashBookEntry = {
	id: number;
	movementDate: string;
	concept: CashConcept;
	amount: number;
	method: PaymentMethod;
	/** The link: the order it belongs to, the payroll week a PAYROLL movement pays and to whom, or
	 * a standalone one's payee. */
	orderId: number | null;
	/** The cuenta de cobro whose payment it's part of: Caja names the cuenta over the order. */
	receivableId: number | null;
	weekNumber: number | null;
	employeeName: string | null;
	payee: string | null;
	description: string | null;
	recordedBy: string;
	/** When it was recorded, epoch seconds: the book shows its time under the date. */
	recordedAt: number;
	receiptNumber: number;
};

/** Caja's row: the entry and whether it has any nota, for its «Tiene notas» icon. */
export type CashBookRow = CashBookEntry & { hasNotes: boolean };

/** One option of Caja's «Concepto» select: a concept, «Todos» (empty) or a joined combination. */
export type ConceptOption = { value: string; label: string };

/** What the «Concepto» select shows: its options, «Todos» first, and the one selected. */
export type ConceptField = { options: ConceptOption[]; selected: string };

// The reader's concepts by Spanish label, after «Todos»; a filter of several concepts, as a
// profit-and-loss line opens, adds its own option right after «Todos», only while it's the filter.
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

/** The filtered period's money in and out, as positive pesos, and their difference. */
export type CashBookTotals = { inflow: number; outflow: number; net: number };

type Clause = { sql: string; params: (string | number)[] };

// Free text over who was paid or paid us and the description; never the notas.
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

// One clause per filter, each narrowing on its own. No joins: the totals stay one SUM over the table.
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
	(_, actor) => {
		const hidden = CASH_CONCEPTS.filter((concept) => !readsConcept(actor, concept));
		return 0 === hidden.length
			? null
			: {
					sql: `cash_movements.concept not in (${hidden.map(() => '?').join(', ')})`,
					params: hidden
				};
	}
];

// A reader without the `payroll` policy never reads a PAYROLL movement, its offsets included: they
// keep their original's concept. Nor is it offered or kept as a filter.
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

async function listEntries(db: D1Database, where: Clause): Promise<CashBookRow[]> {
	const { results } = await db
		.prepare(
			`select cash_movements.id, cash_movements.movement_date, cash_movements.concept, cash_movements.amount,
				cash_movements.payment_method, cash_movements.payee, cash_movements.entity_type,
				cash_movements.entity_id, cash_movements.attributes,
				cash_movements.receipt_number, cash_movements.created_by, cash_movements.created_at,
				payroll_runs.week_number, contacts.full_name,
				${hasNotesSql('CASH_MOVEMENT')} as has_notes
			from cash_movements
			left join payroll_runs on cash_movements.entity_type = 'PAYROLL_RUN' and payroll_runs.id = cash_movements.entity_id
			left join employees on employees.id = payroll_runs.employee_id
			left join contacts on contacts.id = employees.contact_id
			where ${where.sql}
			order by cash_movements.movement_date desc, cash_movements.id desc`
		)
		.bind(...where.params)
		.all<EntryRow & { has_notes: number }>();
	return results.map((row) => ({ ...toEntry(row), hasNotes: 1 === row.has_notes }));
}

// The period's net, not a cash balance: it mixes cash with transfers. One SUM, no join.
async function sumTotals(db: D1Database, where: Clause): Promise<CashBookTotals> {
	const totals = await db
		.prepare(
			`select coalesce(sum(max(amount, 0)), 0) as inflow, coalesce(-sum(min(amount, 0)), 0) as outflow,
				coalesce(sum(amount), 0) as net
			from cash_movements where ${where.sql}`
		)
		.bind(...where.params)
		.first<CashBookTotals>();
	return totals!;
}

/** A movement's receipt, as another movement's detail names it: its sign picks the title. */
export type ReceiptReference = { amount: number; receiptNumber: number };

/**
 * What the movement's receipt prints, plus who recorded it and when, and its correction. Its
 * `employeeName` is the one the settlement's snapshot keeps, as the receipt prints it.
 */
export type MovementDetail = CashBookEntry & {
	otherMethod: string | null;
	bankAccount: string | null;
	/** The movement this one offsets, and the one that offsets it: at most one of the two is set. */
	reverses: ReceiptReference | null;
	reversedBy: ReceiptReference | null;
	/** The settlement a PAYROLL movement pays, as Nómina opens it: its employee and week. */
	settlement: { employeeId: number; periodStart: string } | null;
	/** Whose tab it's on when paid in cash: null, the drawer's. */
	holderEmployeeId: number | null;
};

type DetailRow = Omit<EntryRow, 'full_name'> & {
	employee_snapshot: string | null;
	employee_id: number | null;
	period_start: string | null;
	original_amount: number | null;
	original_receipt_number: number | null;
	correction_amount: number | null;
	correction_receipt_number: number | null;
};

// Only the name is read off payroll's `employee_snapshot`; payroll validates the rest.
const snapshotNameSchema = z.object({ full_name: z.string() });

function toReference(amount: number | null, receiptNumber: number | null): ReceiptReference | null {
	return null === amount || null === receiptNumber ? null : { amount, receiptNumber };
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
		settlement:
			null === row.employee_id || null === row.period_start
				? null
				: { employeeId: row.employee_id, periodStart: row.period_start }
	};
}

/** Who edited a movement last, and when: epoch seconds. */
type LastEdit = { by: string; at: number };

/**
 * A movement as Caja's detail shows it: whether the actor may edit it, offset it and print its
 * receipt, what an edit can't change, who edited it last and when (epoch seconds), and «Notas
 * internas» newest first.
 */
export type MovementScreen = MovementDetail & {
	allows: { edit: string | null; offset: string | null; print: string | null };
	lockedFields: LockedFields;
	edited: LastEdit | null;
	notes: Note[];
};

/**
 * One movement's detail, or null when there's no such movement: a tampered id included, and a
 * PAYROLL one (or its offset) for a reader without the `payroll` policy.
 */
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

// What the actor may do with the movement: each by the rule its write refuses with.
function movementAllows(movement: MovementDetail, actor: Actor): MovementScreen['allows'] {
	const offset = offsetRefusal({
		isOffset: null !== movement.reverses,
		isCorrected: null !== movement.reversedBy
	});
	return {
		edit: refusedFor(actor, POLICIES.editsMovements, null),
		offset: refusedFor(actor, POLICIES.managesCash, offset),
		print: refusedFor(actor, receiptPolicy(movement), null)
	};
}

// From the events, not the row's `updated_*`: the event says the change was an edit.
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
				payroll_runs.employee_id, payroll_runs.period_start,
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

/** One movement of a cuenta de cobro's payment, as its receipt prints it. */
export type ReceiptLine = { id: number; orderId: number; receiptNumber: number; amount: number };

/**
 * A movement's printed receipt: its detail, the company's header and, on a cuenta de cobro's
 * payment, every movement of that payment and their total. Sales prints an order movement's from
 * the order and a cuenta payment's from the cuenta; the rest of Caja stays the manager's.
 */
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
	if (null === movement) {
		return null;
	}
	requireRole(actor, receiptPolicy(movement));
	const payment = null === movement.receivableId ? null : await findReceiptLines(db, movement.id);
	return { movement, company, payment };
}

// Sales prints the receipts of an order's money; a standalone movement's stays the manager's.
function receiptPolicy(movement: MovementDetail): readonly Role[] {
	return null === movement.orderId && null === movement.receivableId
		? POLICIES.managesCash
		: POLICIES.paymentReceipts;
}

// A cuenta de cobro's payment is only ever on orders: every line has one.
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

/**
 * Every movement the filters let through, newest first, and the period's three totals: null for a
 * role that reads the book but not what the company made.
 */
export async function getCashBook(
	db: D1Database,
	input: unknown,
	actor: Actor | null
): Promise<{
	filters: CashBookFilters;
	entries: CashBookRow[];
	totals: CashBookTotals | null;
	conceptField: ConceptField;
}> {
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
	const [entries, totals] = await Promise.all([
		listEntries(db, where),
		hasAnyRole(actor, POLICIES.cashBookTotals) ? sumTotals(db, where) : null
	]);
	return { filters, entries, totals, conceptField: conceptField(filters.concepts, actor) };
}
