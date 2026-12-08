// Cuentas de cobro: a charge for one or more orders of one client, any that isn't CANCELLED. It stores its number,
// client, issue date and «Forma de pago»; its lines and totals are read live from its orders. Never
// deleted: one issued with the wrong orders is fixed by editing them. An order cancelled once billed
// stays in it, adding nothing; when every order is, it reads «Anulada», derived and never stored.

import { z } from 'zod';
import { getTodaysDate } from '$lib/datetime';
import { formatPesos } from '$lib/format';
import { parsePesos } from '$lib/payroll';
import { POLICIES } from '$lib/roles';
import { requireRole, type Actor } from '../actor';
import { auditedInsert, auditedUpdate, type Diff } from '../audit';
import { invalid, messageRefusal, type Refusal, type SaveResult } from '../result';
import { optional, paginate, searchTextSchema } from '../query';
import { recordReceivableInstallments } from './cash';
import { contactAttributesSchema, isAutoDocument, searchClause } from './contacts';
import { BALANCE_DUE_SQL, INSTALLMENT_CONCEPTS_SQL, NET_INSTALLMENTS_SQL } from './order-money';
import { orderAttributesSchema, toPayment, type OrderPayment, type PaymentRow } from './orders';
import { orderItemsSchema, readDiscount, type OrderItem } from './priced-documents';
import { COMPANY_SETTINGS, readSettings, type CompanySettings } from './settings';

const paymentTermsSchema = z.string().trim().min(1, 'Escribe la forma de pago');

export const receivableAttributesSchema = z.strictObject({ payment_terms: paymentTermsSchema });

const idSchema = z.coerce.number().int().positive();

const issueInputSchema = z.object({
	orders: z
		.array(idSchema)
		.min(1, 'Marca al menos un pedido')
		.transform((ids) => [...new Set(ids)]),
	payment_terms: paymentTermsSchema
});

const editInputSchema = issueInputSchema.extend({ id: idSchema });

type EligibleOrder = {
	id: number;
	client_id: number;
	status: string;
	receivable_id: number | null;
	event_date: string;
	order_total: number;
};

type ReceivableRow = { id: number; client_id: number; attributes: string };

const NOT_FOUND: Refusal = messageRefusal('Esa cuenta de cobro no existe');

const NOT_ELIGIBLE: Refusal = messageRefusal(
	'Solo se incluyen pedidos de este cliente que no estén cancelados ni en otra cuenta de cobro',
	'orders'
);

/**
 * The client's orders a cuenta de cobro can bill: the ones `canJoin` lets in, and those already in
 * `receivableId`, which is null when issuing a new one, cancelled ones included.
 */
async function findEligibleOrders(
	db: D1Database,
	{ clientId, receivableId }: { clientId: number; receivableId: number | null }
): Promise<EligibleOrder[]> {
	const { results } = await db
		.prepare(
			`select id, client_id, status, receivable_id, event_date, order_total from orders
			where client_id = ?
			and ((status <> 'CANCELLED' and receivable_id is null) or receivable_id = ?)
			order by event_date, id`
		)
		.bind(clientId, receivableId)
		.all<EligibleOrder>();
	return results;
}

/**
 * An order joins a cuenta when it isn't CANCELLED and has no `receivable_id`, from CONFIRMED on and
 * whatever was paid on it; one already in `receivableId` stays.
 */
function canJoin(order: EligibleOrder, receivableId: number | null): boolean {
	const isInThisCuenta = null !== receivableId && receivableId === order.receivable_id;
	return isInThisCuenta || ('CANCELLED' !== order.status && null === order.receivable_id);
}

function isEveryOrderEligible(
	orderIds: number[],
	eligible: EligibleOrder[],
	receivableId: number | null
): boolean {
	return orderIds.every((id) =>
		eligible.some((order) => order.id === id && canJoin(order, receivableId))
	);
}

async function findClientOf(db: D1Database, orderId: number): Promise<number | null> {
	const row = await db
		.prepare('select client_id from orders where id = ?')
		.bind(orderId)
		.first<{ client_id: number }>();
	return row?.client_id ?? null;
}

function toAttributes(paymentTerms: string): string {
	return JSON.stringify(receivableAttributesSchema.parse({ payment_terms: paymentTerms }));
}

// An array can't go in `events`: it's logged as JSON text, as the JSON columns are.
function toLoggedIds(orderIds: number[]): string {
	return JSON.stringify(orderIds.toSorted((first, second) => first - second));
}

type IssuedReceivable = {
	clientId: number;
	paymentTerms: string;
	orders: EligibleOrder[];
};

// The cuenta's id from the highest one, not `last_insert_rowid()`: by now that's its event's. Inside
// the atomic batch it's the row just inserted, since AUTOINCREMENT never hands out a lower one.
function issueStatements(db: D1Database, actor: Actor, issued: IssuedReceivable) {
	const insert = auditedInsert(db, {
		table: 'receivables',
		entityType: 'RECEIVABLE',
		actor,
		values: {
			client_id: issued.clientId,
			issue_date: getTodaysDate(),
			attributes: toAttributes(issued.paymentTerms)
		},
		logged: { order_ids: toLoggedIds(issued.orders.map(({ id }) => id)) }
	});
	const links = issued.orders.flatMap((order) =>
		auditedUpdate(db, {
			table: 'orders',
			entityType: 'ORDER',
			actor,
			id: order.id,
			current: order,
			changes: {},
			computed: {
				receivable_id: { sql: 'select max(id) from receivables', params: [], isLogged: true }
			},
			action: 'RECEIVABLE_LINKED'
		})
	);
	return [...insert, ...links];
}

/**
 * «Emitir cuenta de cobro»: the row, each checked order linked to it, and their events, in one batch.
 * Its client is the orders': the first one's, which the others must share.
 */
export async function issueReceivable(
	db: D1Database,
	input: unknown,
	actor: Actor | null
): Promise<SaveResult<{ id: number }>> {
	requireRole(actor, POLICIES.receivables);
	const parsed = issueInputSchema.safeParse(input);
	if (!parsed.success) {
		return invalid(parsed.error);
	}
	const { orders: orderIds, payment_terms: paymentTerms } = parsed.data;
	const clientId = await findClientOf(db, orderIds[0]);
	if (null === clientId) {
		return NOT_ELIGIBLE;
	}
	const eligible = await findEligibleOrders(db, { clientId, receivableId: null });
	if (!isEveryOrderEligible(orderIds, eligible, null)) {
		return NOT_ELIGIBLE;
	}
	const orders = eligible.filter(({ id }) => orderIds.includes(id));
	// ponytail: two saves racing on one order both pass the check above; a guarded link if it ever happens.
	const results = await db.batch(issueStatements(db, actor, { clientId, paymentTerms, orders }));
	return { ok: true, id: results[0].meta.last_row_id };
}

async function findRow(db: D1Database, id: number): Promise<ReceivableRow | null> {
	const row = await db
		.prepare('select id, client_id, attributes from receivables where id = ?')
		.bind(id)
		.first<ReceivableRow>();
	if (null !== row) {
		receivableAttributesSchema.parse(JSON.parse(row.attributes));
	}
	return row;
}

type ReceivableEdit = {
	row: ReceivableRow;
	paymentTerms: string;
	joining: EligibleOrder[];
	leaving: EligibleOrder[];
	loggedOrders: Diff;
};

function orderLinkStatements(db: D1Database, actor: Actor, edit: ReceivableEdit) {
	const link = (order: EligibleOrder, receivableId: number | null, action: string) =>
		auditedUpdate(db, {
			table: 'orders',
			entityType: 'ORDER',
			actor,
			id: order.id,
			current: order,
			changes: { receivable_id: receivableId },
			action
		});
	return [
		...edit.joining.flatMap((order) => link(order, edit.row.id, 'RECEIVABLE_LINKED')),
		...edit.leaving.flatMap((order) => link(order, null, 'RECEIVABLE_UNLINKED'))
	];
}

function editStatements(db: D1Database, actor: Actor, edit: ReceivableEdit) {
	const update = auditedUpdate(db, {
		table: 'receivables',
		entityType: 'RECEIVABLE',
		actor,
		id: edit.row.id,
		current: edit.row,
		changes: { attributes: toAttributes(edit.paymentTerms) },
		jsonColumns: ['attributes'],
		logged: edit.loggedOrders
	});
	return [...update, ...orderLinkStatements(db, actor, edit)];
}

type EditRequest = { orderIds: number[]; paymentTerms: string; eligible: EligibleOrder[] };

function planEdit(
	row: ReceivableRow,
	{ orderIds, paymentTerms, eligible }: EditRequest
): ReceivableEdit {
	const current = eligible.filter((order) => row.id === order.receivable_id);
	const joining = eligible.filter(
		(order) => orderIds.includes(order.id) && row.id !== order.receivable_id
	);
	const leaving = current.filter((order) => !orderIds.includes(order.id));
	const isSameOrders = 0 === joining.length + leaving.length;
	const loggedOrders: Diff = isSameOrders
		? { before: {}, after: {} }
		: {
				before: { order_ids: toLoggedIds(current.map(({ id }) => id)) },
				after: { order_ids: toLoggedIds(orderIds) }
			};
	return { row, paymentTerms, joining, leaving, loggedOrders };
}

/**
 * «Editar»: its orders and «Forma de pago», in one batch. The number, the client and the issue date
 * never change. A save that changes nothing writes nothing.
 */
export async function updateReceivable(
	db: D1Database,
	input: unknown,
	actor: Actor | null
): Promise<SaveResult<{ id: number }>> {
	requireRole(actor, POLICIES.receivables);
	const parsed = editInputSchema.safeParse(input);
	if (!parsed.success) {
		return invalid(parsed.error);
	}
	const { id, orders: orderIds, payment_terms: paymentTerms } = parsed.data;
	const row = await findRow(db, id);
	if (null === row) {
		return NOT_FOUND;
	}
	const eligible = await findEligibleOrders(db, { clientId: row.client_id, receivableId: id });
	if (!isEveryOrderEligible(orderIds, eligible, id)) {
		return NOT_ELIGIBLE;
	}
	const edit = planEdit(row, { orderIds, paymentTerms, eligible });
	const statements = editStatements(db, actor, edit);
	if (0 < statements.length) {
		await db.batch(statements);
	}
	return { ok: true, id };
}

const paymentInputSchema = z.object({ id: idSchema, amount: z.string().default('') });

type Share = { orderId: number; amount: number };

// What each of the cuenta's orders still owes, its Saldo; a CANCELLED one owes nothing.
async function findShares(db: D1Database, receivableId: number): Promise<Share[]> {
	const { results } = await db
		.prepare(
			`select id as orderId, ${BALANCE_DUE_SQL} as amount from orders
			where receivable_id = ? and status <> 'CANCELLED' order by id`
		)
		.bind(receivableId)
		.all<Share>();
	return results;
}

// A cuenta is paid once and in full: only its whole balance, and nothing once it's paid. An order
// paid over its total would need the split to place a credit, so it's corrected first.
function paymentRefusal(shares: Share[], typedAmount: string): Refusal | null {
	if (0 === shares.length) {
		return messageRefusal('Esta cuenta de cobro está anulada.');
	}
	const overpaid = shares.find(({ amount }) => amount < 0);
	if (undefined !== overpaid) {
		return messageRefusal(
			`El pedido #${overpaid.orderId} quedó pagado de más: corrígelo antes de pagar la cuenta.`
		);
	}
	const balance = shares.reduce((sum, { amount }) => sum + amount, 0);
	if (0 === balance) {
		return messageRefusal('Esta cuenta de cobro ya está pagada.');
	}
	if (parsePesos(typedAmount) === balance) {
		return null;
	}
	return messageRefusal(`La cuenta de cobro se paga completa: ${formatPesos(balance)}.`);
}

/**
 * «Registrar pago»: the cuenta takes no payment of its own. The whole balance, typed once, lands as
 * one INSTALLMENT on each order with a Saldo, for that Saldo, whatever the form posts as its concept.
 * `payee` copies the client's current name. Returns the first movement's id.
 */
export async function recordReceivablePayment(
	db: D1Database,
	input: unknown,
	actor: Actor | null
): Promise<SaveResult<{ id: number }>> {
	requireRole(actor, POLICIES.receivables);
	const parsed = paymentInputSchema.safeParse(input);
	if (!parsed.success) {
		return NOT_FOUND;
	}
	const row = await findRow(db, parsed.data.id);
	if (null === row) {
		return NOT_FOUND;
	}
	const shares = await findShares(db, row.id);
	const refusal = paymentRefusal(shares, parsed.data.amount);
	if (null !== refusal) {
		return refusal;
	}
	const { name: payee } = await findClient(db, row.client_id);
	const payment = {
		form: input,
		receivableId: row.id,
		payee,
		shares: shares.filter(({ amount }) => 0 < amount)
	};
	return recordReceivableInstallments(db, payment, actor);
}

export type ReceivablePayment = OrderPayment & {
	/** The order it was recorded on: a cuenta takes no payment of its own. */
	orderId: number;
};

export type ReceivableOrder = {
	id: number;
	eventDate: string;
	orderTotal: number;
	/** Cancelled once billed: it stays, adding nothing to the total. */ isCancelled: boolean;
};

/** Over `receivables` in the caller's query: 1 when every one of its orders is CANCELLED, «Anulada». */
const RECEIVABLE_VOID_SQL = `not exists (select 1 from orders
	where receivable_id = receivables.id and status <> 'CANCELLED')`;

// The cuenta's figures are its orders': a CANCELLED order stays in it but adds nothing to its total
// or balance, and its payments still count as paid.
const RECEIVABLE_TOTAL_SQL = `coalesce((select sum(order_total) from orders
	where receivable_id = receivables.id and status <> 'CANCELLED'), 0)`;

const RECEIVABLE_PAID_SQL = `coalesce((select sum(${NET_INSTALLMENTS_SQL}) from orders
	where receivable_id = receivables.id), 0)`;

/** The non-cancelled orders' Saldo: negative is the client's credit. */
const RECEIVABLE_BALANCE_SQL = `coalesce((select sum(${BALANCE_DUE_SQL}) from orders
	where receivable_id = receivables.id and status <> 'CANCELLED'), 0)`;

export type ReceivableClient = {
	/** The contact's id. */ id: number;
	name: string;
	phone: string | null;
	whatsapp: string | null;
	/** Null when it's automatic. */ documentId: string | null;
};

export type ReceivableDetail = {
	id: number;
	issueDate: string;
	paymentTerms: string;
	client: ReceivableClient;
	orders: ReceivableOrder[];
	payments: ReceivablePayment[];
	total: number;
	paid: number;
	balance: number;
	/** «Anulada»: every order is CANCELLED. */ isVoid: boolean;
};

type ClientRow = {
	contact_id: number;
	full_name: string;
	phone: string | null;
	whatsapp: string | null;
	document_id: string;
};

type DetailRow = ClientRow & {
	id: number;
	issue_date: string;
	attributes: string;
	contact_attributes: string;
	total: number;
	paid: number;
	balance: number;
	is_void: number;
};

async function findDetailRow(db: D1Database, id: number): Promise<DetailRow | null> {
	return db
		.prepare(
			`select receivables.id, issue_date, receivables.attributes, contacts.id as contact_id, full_name, phone, whatsapp, document_id,
			contacts.attributes as contact_attributes,
			${RECEIVABLE_TOTAL_SQL} as total, ${RECEIVABLE_PAID_SQL} as paid,
			${RECEIVABLE_BALANCE_SQL} as balance, ${RECEIVABLE_VOID_SQL} as is_void
			from receivables join contacts on contacts.id = receivables.client_id
			where receivables.id = ?`
		)
		.bind(id)
		.first<DetailRow>();
}

async function findOrders(db: D1Database, id: number): Promise<ReceivableOrder[]> {
	const { results } = await db
		.prepare(
			`select id, event_date, order_total, status from orders where receivable_id = ? order by id`
		)
		.bind(id)
		.all<OrderLine>();
	return results.map(toFormOrder);
}

async function findPayments(db: D1Database, id: number): Promise<ReceivablePayment[]> {
	const { results } = await db
		.prepare(
			`select cash_movements.id, movement_date, concept, amount, payment_method,
			json_extract(cash_movements.attributes, '$.other_method') as other_method, payee,
			receipt_number, json_extract(cash_movements.attributes, '$.description') as description,
			entity_id as order_id from cash_movements
			where entity_type = 'ORDER' and concept in ${INSTALLMENT_CONCEPTS_SQL}
			and entity_id in (select id from orders where receivable_id = ?)
			order by movement_date, id`
		)
		.bind(id)
		.all<PaymentRow & { order_id: number }>();
	return results.map((row) => ({ ...toPayment(row), orderId: row.order_id }));
}

function toClient(row: ClientRow): ReceivableClient {
	return {
		id: row.contact_id,
		name: row.full_name,
		phone: row.phone,
		whatsapp: row.whatsapp,
		documentId: isAutoDocument(row.document_id) ? null : row.document_id
	};
}

function toDetail(row: DetailRow): Omit<ReceivableDetail, 'orders' | 'payments'> {
	const attributes = receivableAttributesSchema.parse(JSON.parse(row.attributes));
	return {
		id: row.id,
		issueDate: row.issue_date,
		paymentTerms: attributes.payment_terms,
		client: toClient(row),
		total: row.total,
		paid: row.paid,
		balance: row.balance,
		isVoid: 1 === row.is_void
	};
}

/** The detail screen: its fields, orders, payments, oldest first, and balance. Null if there's none. */
export async function getReceivableDetail(
	db: D1Database,
	id: unknown,
	actor: Actor | null
): Promise<ReceivableDetail | null> {
	requireRole(actor, POLICIES.receivables);
	const parsedId = idSchema.safeParse(id);
	if (!parsedId.success) {
		return null;
	}
	const [row, orders, payments] = await Promise.all([
		findDetailRow(db, parsedId.data),
		findOrders(db, parsedId.data),
		findPayments(db, parsedId.data)
	]);
	if (null === row) {
		return null;
	}
	return { ...toDetail(row), orders, payments };
}

export type PrintedOrder = {
	id: number;
	items: OrderItem[];
	itemsTotal: number;
	rentalDays: number;
	discount: number;
	transportCost: number;
	orderTotal: number;
};

export type ReceivablePrintout = {
	id: number;
	issueDate: string;
	paymentTerms: string;
	client: ReceivableClient & { address: string };
	/** The orders that aren't CANCELLED: a cancelled one prints no block and leaves «Concepto». */
	orders: PrintedOrder[];
	total: number;
	/** What was paid on the cuenta: when it isn't 0, «ABONOS» and «SALDO A PAGAR» print. */
	paid: number;
	balance: number;
	/** «Anulada»: every order is CANCELLED, so none prints. */ isVoid: boolean;
	company: CompanySettings;
};

type PrintedOrderRow = Omit<PrintedOrder, 'items' | 'discount'> & {
	order_items: string;
	attributes: string;
};

async function findPrintedOrders(db: D1Database, id: number): Promise<PrintedOrder[]> {
	const { results } = await db
		.prepare(
			`select id, order_items, items_total as itemsTotal, rental_days as rentalDays, attributes,
			transport_cost as transportCost, order_total as orderTotal from orders
			where receivable_id = ? and status <> 'CANCELLED' order by id`
		)
		.bind(id)
		.all<PrintedOrderRow>();
	return results.map(({ order_items: orderItems, attributes, ...order }) => ({
		...order,
		items: orderItemsSchema.parse(JSON.parse(orderItems)),
		discount: readDiscount(orderAttributesSchema.parse(JSON.parse(attributes))).discount
	}));
}

function toAddress(contactAttributes: string): string {
	const { address_1, address_2 } = contactAttributesSchema.parse(JSON.parse(contactAttributes));
	return [address_1, address_2].filter(Boolean).join(', ');
}

/** The letter sheets: the client is read live from the contact. Null if there's no such cuenta. */
export async function getReceivablePrintout(
	db: D1Database,
	id: unknown,
	actor: Actor | null
): Promise<ReceivablePrintout | null> {
	requireRole(actor, POLICIES.receivables);
	const parsedId = idSchema.safeParse(id);
	if (!parsedId.success) {
		return null;
	}
	const [row, orders, company] = await Promise.all([
		findDetailRow(db, parsedId.data),
		findPrintedOrders(db, parsedId.data),
		readSettings(db, COMPANY_SETTINGS)
	]);
	if (null === row) {
		return null;
	}
	const detail = toDetail(row);
	const client = { ...detail.client, address: toAddress(row.contact_attributes) };
	return { ...detail, client, orders, company };
}

export type ReceivableForm = {
	client: ReceivableClient;
	/** The checklist, by event date. */ orders: ReceivableOrder[];
	checkedOrderIds: number[];
	paymentTerms: string;
};

async function findClient(db: D1Database, clientId: number): Promise<ReceivableClient> {
	const row = await db
		.prepare(
			'select id as contact_id, full_name, phone, whatsapp, document_id from contacts where id = ?'
		)
		.bind(clientId)
		.first<ClientRow>();
	if (null === row) {
		throw new Error(`Contact ${clientId} is gone: contacts are never deleted`);
	}
	return toClient(row);
}

type OrderLine = Pick<EligibleOrder, 'id' | 'event_date' | 'order_total' | 'status'>;

function toFormOrder(order: OrderLine): ReceivableOrder {
	return {
		id: order.id,
		eventDate: order.event_date,
		orderTotal: order.order_total,
		isCancelled: 'CANCELLED' === order.status
	};
}

/**
 * The form to issue a cuenta from an order, which comes checked. Null when that order can't start
 * one: it doesn't exist, is CANCELLED or is already billed.
 */
export async function getReceivableIssueForm(
	db: D1Database,
	orderId: unknown,
	actor: Actor | null
): Promise<ReceivableForm | null> {
	requireRole(actor, POLICIES.receivables);
	const parsedId = idSchema.safeParse(orderId);
	if (!parsedId.success) {
		return null;
	}
	const clientId = await findClientOf(db, parsedId.data);
	if (null === clientId) {
		return null;
	}
	const eligible = await findEligibleOrders(db, { clientId, receivableId: null });
	if (!isEveryOrderEligible([parsedId.data], eligible, null)) {
		return null;
	}
	return {
		client: await findClient(db, clientId),
		orders: eligible.map(toFormOrder),
		checkedOrderIds: [parsedId.data],
		paymentTerms: 'Contado'
	};
}

/**
 * The form to edit a cuenta: its orders checked, a cancelled one included, and the client's other
 * eligible ones not.
 */
export async function getReceivableEditForm(
	db: D1Database,
	id: unknown,
	actor: Actor | null
): Promise<ReceivableForm | null> {
	requireRole(actor, POLICIES.receivables);
	const parsedId = idSchema.safeParse(id);
	if (!parsedId.success) {
		return null;
	}
	const row = await findRow(db, parsedId.data);
	if (null === row) {
		return null;
	}
	const eligible = await findEligibleOrders(db, {
		clientId: row.client_id,
		receivableId: row.id
	});
	return {
		client: await findClient(db, row.client_id),
		orders: eligible.map(toFormOrder),
		checkedOrderIds: eligible
			.filter((order) => row.id === order.receivable_id)
			.map(({ id: orderId }) => orderId),
		paymentTerms: receivableAttributesSchema.parse(JSON.parse(row.attributes)).payment_terms
	};
}

/** A page of the list: it never loads the whole table. */
export const RECEIVABLES_PAGE_SIZE = 20;

// `page` past the last one shows the last: a typed URL is tolerated like any other filter.
const listSchema = z.object({
	text: optional(searchTextSchema),
	hasBalance: optional(z.literal('1').transform(() => true)),
	page: z.coerce.number().int().min(1).catch(1)
});

export type ReceivableFilters = z.output<typeof listSchema>;

export type ReceivableSummary = {
	id: number;
	clientName: string;
	issueDate: string;
	total: number;
	/** Negative is the client's credit. */
	balance: number;
	/** «Anulada», read in place of the balance. */ isVoid: boolean;
};

/** The filters come back parsed, `page` clamped: what the screen shows is what was applied. */
export type ReceivablePage = {
	receivables: ReceivableSummary[];
	total: number;
	pageCount: number;
	filters: ReceivableFilters;
};

// The order list's search, over the contact: a cuenta freezes no client, and prints the current one.
function listClauses(filters: ReceivableFilters) {
	const search = undefined === filters.text ? null : searchClause(filters.text);
	const pending = filters.hasBalance
		? { sql: `(${RECEIVABLE_BALANCE_SQL}) > 0`, params: [] }
		: null;
	return [search, pending].filter((clause) => null !== clause);
}

function toSummary(row: Omit<ReceivableSummary, 'isVoid'> & { isVoid: number }): ReceivableSummary {
	return { ...row, isVoid: 1 === row.isVoid };
}

/** One page of cuentas de cobro, newest first, narrowed by every filter at once. */
export async function listReceivables(
	db: D1Database,
	input: unknown,
	actor: Actor | null
): Promise<ReceivablePage> {
	requireRole(actor, POLICIES.receivables);
	const parsed = listSchema.parse(input ?? {});
	const clauses = listClauses(parsed);
	const where = clauses.map(({ sql }) => `(${sql})`).join(' and ') || '1';
	const params = clauses.flatMap((clause) => clause.params);
	const source = `from receivables join contacts on contacts.id = receivables.client_id
		where ${where}`;
	const count = await db
		.prepare(`select count(*) as total ${source}`)
		.bind(...params)
		.first<{ total: number }>();
	const total = count?.total ?? 0;
	const { page, pageCount, offset } = paginate(total, parsed.page, RECEIVABLES_PAGE_SIZE);
	const filters = { ...parsed, page };
	const { results } = await db
		.prepare(
			`select receivables.id, full_name as clientName, issue_date as issueDate,
			${RECEIVABLE_TOTAL_SQL} as total, ${RECEIVABLE_BALANCE_SQL} as balance,
			${RECEIVABLE_VOID_SQL} as isVoid
			${source} order by receivables.id desc limit ? offset ?`
		)
		.bind(...params, RECEIVABLES_PAGE_SIZE, offset)
		.all<Omit<ReceivableSummary, 'isVoid'> & { isVoid: number }>();
	return { receivables: results.map(toSummary), total, pageCount, filters };
}
