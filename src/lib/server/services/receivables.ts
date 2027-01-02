import { z } from 'zod';
import { getTodaysDate } from '#lib/datetime.ts';
import { accountingSince } from '#lib/receivable-freeze.ts';
import { fold, formatPesos } from '#lib/format.ts';
import { parsePesos } from '#lib/payroll.ts';
import { POLICIES } from '#lib/roles.ts';
import { requireRole, type Actor } from '../actor';
import { auditedInsert, auditedUpdate, type Diff } from '../audit';
import { createPublicToken, publicTokenSchema } from '../public-token';
import { invalid, messageRefusal, type Refusal, type SaveResult } from '../result';
import {
	containing,
	type Clause,
	foldedSql,
	listWhere,
	optional,
	orderBySql,
	PAGE_SIZE,
	paginate,
	searchTextSchema,
	sortFields
} from '../query';
import { recordReceivableInstallments } from './cash';
import { contactAttributesSchema, isAutoDocument, searchClause } from './contacts';
import {
	BALANCE_DUE_SQL,
	BILLABLE_ORDER_SQL,
	INSTALLMENT_CONCEPTS_SQL,
	isBillable,
	issueRefusal,
	NET_INSTALLMENTS_SQL,
	RECEIVABLE_SERVICE_DATE_SQL
} from './order-money';
import {
	orderAttributesSchema,
	toPayment,
	type OrderPayment,
	type OrderStatus,
	type PaymentRow
} from './orders';
import { orderItemsSchema, readDiscount, type OrderItem } from './priced-documents';
import { accountingRefusal, computeFreeze, readFreeze, readFreezeDay } from './billing-freeze';
import { COMPANY_SETTINGS, readSettings, type CompanySettings } from './settings';

const paymentTermsSchema = z.string().trim().min(1, 'Escribe la forma de pago');

export const receivableAttributesSchema = z.strictObject({ payment_terms: paymentTermsSchema });

const idSchema = z.coerce.number().int().positive();

const issueInputSchema = z.object({
	orders: z
		.array(idSchema, 'Marca al menos un pedido')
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
	paid: number;
	balance: number;
};

type ReceivableRow = {
	id: number;
	client_id: number;
	attributes: string;
	service_date: string;
};

const NOT_FOUND: Refusal = messageRefusal('Esa cuenta de cobro no existe.');

const NOT_ELIGIBLE: Refusal = messageRefusal(
	'Solo se incluyen pedidos de este cliente que no estén cancelados ni en otra cuenta de cobro.',
	'orders'
);

async function findEligibleOrders(
	db: D1Database,
	{ clientId, receivableId }: { clientId: number; receivableId: number | null }
): Promise<EligibleOrder[]> {
	const { results } = await db
		.prepare(
			`select id, client_id, status, receivable_id, event_date, order_total,
			${NET_INSTALLMENTS_SQL} as paid, ${BALANCE_DUE_SQL} as balance from orders
			where client_id = ?
			and (${BILLABLE_ORDER_SQL} or receivable_id = ?)
			order by event_date, id`
		)
		.bind(clientId, receivableId)
		.all<EligibleOrder>();
	return results;
}

function canJoin(order: EligibleOrder, receivableId: number | null): boolean {
	const isInThisCuenta = null !== receivableId && receivableId === order.receivable_id;
	return (
		isInThisCuenta ||
		isBillable({ status: order.status as OrderStatus, receivableId: order.receivable_id })
	);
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

async function singleOrderRefusal(db: D1Database, orderIds: number[]): Promise<Refusal> {
	if (1 !== orderIds.length) {
		return NOT_ELIGIBLE;
	}
	const row = await db
		.prepare('select status, receivable_id as receivableId from orders where id = ?')
		.bind(orderIds[0])
		.first<{ status: OrderStatus; receivableId: number | null }>();
	const reason = null === row ? null : issueRefusal(row);
	return null === reason ? NOT_ELIGIBLE : messageRefusal(reason, 'orders');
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

function toLoggedIds(orderIds: number[]): string {
	return JSON.stringify(orderIds.toSorted((first, second) => first - second));
}

type IssuedReceivable = {
	clientId: number;
	paymentTerms: string;
	orders: EligibleOrder[];
};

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
		unlogged: { public_token: createPublicToken() },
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
		return await singleOrderRefusal(db, orderIds);
	}
	const orders = eligible.filter(({ id }) => orderIds.includes(id));
	const results = await db.batch(issueStatements(db, actor, { clientId, paymentTerms, orders }));
	return { ok: true, id: results[0].meta.last_row_id };
}

async function findRow(db: D1Database, id: number): Promise<ReceivableRow | null> {
	const row = await db
		.prepare(
			`select id, client_id, attributes, ${RECEIVABLE_SERVICE_DATE_SQL} as service_date
			from receivables where id = ?`
		)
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
	if ((await readFreeze(db, row.service_date)).isInAccounting) {
		return accountingRefusal(id);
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

function settlementRefusal(shares: Share[]): string | null {
	if (0 === shares.length) {
		return 'Esta cuenta de cobro está anulada.';
	}
	const overpaid = shares.find(({ amount }) => amount < 0);
	if (undefined !== overpaid) {
		return `El pedido #${overpaid.orderId} quedó pagado de más: corrígelo antes de pagar la cuenta.`;
	}
	return 0 === shares.reduce((sum, { amount }) => sum + amount, 0)
		? 'Esta cuenta de cobro ya está pagada.'
		: null;
}

function paymentRefusal(shares: Share[], typedAmount: string): Refusal | null {
	const settled = settlementRefusal(shares);
	if (null !== settled) {
		return messageRefusal(settled);
	}
	const balance = shares.reduce((sum, { amount }) => sum + amount, 0);
	if (parsePesos(typedAmount) === balance) {
		return null;
	}
	return messageRefusal(`La cuenta de cobro se paga completa: ${formatPesos(balance)}.`);
}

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
	orderId: number;
};

export type ReceivableOrder = {
	id: number;
	eventDate: string;
	orderTotal: number;
	isCancelled: boolean;
};

const RECEIVABLE_VOID_SQL = `not exists (select 1 from orders
	where receivable_id = receivables.id and status <> 'CANCELLED')`;

const RECEIVABLE_TOTAL_SQL = `coalesce((select sum(order_total) from orders
	where receivable_id = receivables.id and status <> 'CANCELLED'), 0)`;

const RECEIVABLE_PAID_SQL = `coalesce((select sum(${NET_INSTALLMENTS_SQL}) from orders
	where receivable_id = receivables.id), 0)`;

const RECEIVABLE_BALANCE_SQL = `coalesce((select sum(${BALANCE_DUE_SQL}) from orders
	where receivable_id = receivables.id and status <> 'CANCELLED'), 0)`;

export type ReceivableClient = {
	contactId: number;
	name: string;
	phone: string | null;
	whatsapp: string | null;
	documentId: string | null;
};

export type ReceivableDetail = {
	id: number;
	serviceDate: string;
	issueDate: string;
	paymentTerms: string;
	client: ReceivableClient & { address: string };
	orders: ReceivableOrder[];
	payments: ReceivablePayment[];
	total: number;
	paid: number;
	balance: number;
	isVoid: boolean;
	lastOpenDay: string;
	publicToken: string | null;
	allows: { payment: string | null; edit: string | null };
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
	service_date: string;
	attributes: string;
	contact_attributes: string;
	public_token: string | null;
	total: number;
	paid: number;
	balance: number;
	is_void: number;
};

async function findDetailRow(
	db: D1Database,
	key: { id: number } | { token: string }
): Promise<DetailRow | null> {
	const [column, value] = 'id' in key ? ['id', key.id] : ['public_token', key.token];
	return db
		.prepare(
			`select receivables.id, issue_date, ${RECEIVABLE_SERVICE_DATE_SQL} as service_date, receivables.attributes, receivables.public_token, contacts.id as contact_id, full_name, phone, whatsapp, document_id,
			contacts.attributes as contact_attributes,
			${RECEIVABLE_TOTAL_SQL} as total, ${RECEIVABLE_PAID_SQL} as paid,
			${RECEIVABLE_BALANCE_SQL} as balance, ${RECEIVABLE_VOID_SQL} as is_void
			from receivables join contacts on contacts.id = receivables.client_id
			where receivables.${column} = ?`
		)
		.bind(value)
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
		contactId: row.contact_id,
		name: row.full_name,
		phone: row.phone,
		whatsapp: row.whatsapp,
		documentId: isAutoDocument(row.document_id) ? null : row.document_id
	};
}

function toDetail(
	row: DetailRow
): Omit<ReceivableDetail, 'orders' | 'payments' | 'allows' | 'lastOpenDay' | 'issueDate'> {
	const attributes = receivableAttributesSchema.parse(JSON.parse(row.attributes));
	return {
		id: row.id,
		serviceDate: row.service_date,
		paymentTerms: attributes.payment_terms,
		client: { ...toClient(row), address: toAddress(row.contact_attributes) },
		total: row.total,
		paid: row.paid,
		balance: row.balance,
		isVoid: 1 === row.is_void,
		publicToken: row.public_token
	};
}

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
	const [row, orders, payments, shares] = await Promise.all([
		findDetailRow(db, { id: parsedId.data }),
		findOrders(db, parsedId.data),
		findPayments(db, parsedId.data),
		findShares(db, parsedId.data)
	]);
	if (null === row) {
		return null;
	}
	const { lastOpenDay, isInAccounting } = await readFreeze(db, row.service_date);
	const allows = {
		payment: settlementRefusal(shares),
		edit: isInAccounting ? accountingSince(lastOpenDay) : null
	};
	return { ...toDetail(row), issueDate: row.issue_date, orders, payments, lastOpenDay, allows };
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
	serviceDate: string;
	paymentTerms: string;
	client: ReceivableClient & { address: string };
	orders: PrintedOrder[];
	total: number;
	paid: number;
	balance: number;
	isVoid: boolean;
	signature: string;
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

async function toPrintout(
	db: D1Database,
	row: DetailRow | null
): Promise<ReceivablePrintout | null> {
	if (null === row) {
		return null;
	}
	const [orders, company, { RECEIVABLES_SIGNATURE: signature }] = await Promise.all([
		findPrintedOrders(db, row.id),
		readSettings(db, COMPANY_SETTINGS),
		readSettings(db, ['RECEIVABLES_SIGNATURE'])
	]);
	return { ...toDetail(row), orders, company, signature };
}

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
	return toPrintout(db, await findDetailRow(db, { id: parsedId.data }));
}

export async function getReceivablePrintoutByToken(
	db: D1Database,
	token: unknown
): Promise<ReceivablePrintout | null> {
	const parsedToken = publicTokenSchema.safeParse(token);
	if (!parsedToken.success) {
		return null;
	}
	return toPrintout(db, await findDetailRow(db, { token: parsedToken.data }));
}

export type ReceivableFormOrder = ReceivableOrder & { paid: number; balance: number };

export type ReceivableForm = {
	client: ReceivableClient;
	orders: ReceivableFormOrder[];
	originOrderId: number | null;
	checkedOrderIds: number[];
	linkedOrderIds: number[];
	paymentTerms: string;
	freezeDay: number;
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

type OrderLine = Pick<
	EligibleOrder,
	'id' | 'event_date' | 'order_total' | 'status' | 'paid' | 'balance'
>;

function toFormOrder(order: OrderLine): ReceivableFormOrder {
	return {
		id: order.id,
		eventDate: order.event_date,
		orderTotal: order.order_total,
		isCancelled: 'CANCELLED' === order.status,
		paid: order.paid,
		balance: order.balance
	};
}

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
	const origin = eligible.filter((order) => parsedId.data === order.id);
	const others = eligible.filter((order) => parsedId.data !== order.id);
	return {
		client: await findClient(db, clientId),
		orders: [...origin, ...others].map(toFormOrder),
		originOrderId: parsedId.data,
		checkedOrderIds: [parsedId.data],
		linkedOrderIds: [],
		paymentTerms: 'Contado',
		freezeDay: await readFreezeDay(db)
	};
}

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
	const linked = eligible.filter((order) => row.id === order.receivable_id);
	return {
		client: await findClient(db, row.client_id),
		orders: eligible.map(toFormOrder),
		originOrderId: null,
		checkedOrderIds: linked.map(({ id: orderId }) => orderId),
		linkedOrderIds: linked.map(({ id: orderId }) => orderId),
		paymentTerms: receivableAttributesSchema.parse(JSON.parse(row.attributes)).payment_terms,
		freezeDay: await readFreezeDay(db)
	};
}

const listSchema = z.object({
	text: optional(searchTextSchema),
	hasBalance: optional(z.literal('1').transform(() => true)),
	from: optional(z.iso.date()),
	to: optional(z.iso.date()),
	...sortFields(['id', 'client', 'date', 'total', 'balance', 'status']),
	page: z.coerce.number().int().min(1).catch(1)
});

const LIST_SORTS = {
	columns: {
		id: 'receivables.id',
		client: 'full_name collate nocase',
		date: 'serviceDate',
		total: RECEIVABLE_TOTAL_SQL,
		balance: RECEIVABLE_BALANCE_SQL,
		status: `case when ${RECEIVABLE_VOID_SQL} then 2 when ${RECEIVABLE_BALANCE_SQL} > 0 then 0 else 1 end`
	},
	latestFirst: 'id',
	idSql: 'receivables.id'
} as const;

export type ReceivableFilters = z.output<typeof listSchema>;

export type ReceivableSummary = {
	id: number;
	clientName: string;
	serviceDate: string;
	total: number;
	balance: number;
	isVoid: boolean;
	isInAccounting: boolean;
};

type SummaryRow = Omit<ReceivableSummary, 'isVoid' | 'isInAccounting'> & { isVoid: number };

export type ReceivablePage = {
	receivables: ReceivableSummary[];
	hasRecords: boolean;
	total: number;
	pageCount: number;
	filters: ReceivableFilters;
};

function whereOf(filters: ReceivableFilters) {
	const search = undefined === filters.text ? null : searchClause(filters.text);
	const pending = filters.hasBalance
		? { sql: `(${RECEIVABLE_BALANCE_SQL}) > 0`, params: [] }
		: null;
	const from =
		undefined === filters.from
			? null
			: { sql: `${RECEIVABLE_SERVICE_DATE_SQL} >= ?`, params: [filters.from] };
	const to =
		undefined === filters.to
			? null
			: { sql: `${RECEIVABLE_SERVICE_DATE_SQL} <= ?`, params: [filters.to] };
	return listWhere(
		[pending, from, to].filter((clause) => null !== clause),
		{ text: filters.text, clause: search, idSql: 'receivables.id' }
	);
}

function toSummary(row: SummaryRow, freezeDay: number): ReceivableSummary {
	return {
		...row,
		isVoid: 1 === row.isVoid,
		isInAccounting: computeFreeze(row.serviceDate, freezeDay).isInAccounting
	};
}

async function countReceivables(
	db: D1Database,
	source: string,
	params: Clause['params']
): Promise<{ total: number; hasRecords: boolean }> {
	const count = await db
		.prepare(
			`select count(*) as total, exists (select 1 from receivables) as has_records ${source}`
		)
		.bind(...params)
		.first<{ total: number; has_records: number }>();
	return { total: count?.total ?? 0, hasRecords: 1 === count?.has_records };
}

export async function listReceivables(
	db: D1Database,
	input: unknown,
	actor: Actor | null
): Promise<ReceivablePage> {
	requireRole(actor, POLICIES.receivables);
	const parsed = listSchema.parse(input ?? {});
	const { where, params } = whereOf(parsed);
	const source = `from receivables join contacts on contacts.id = receivables.client_id
		where ${where}`;
	const { total, hasRecords } = await countReceivables(db, source, params);
	const { page, pageCount, offset } = paginate(total, parsed.page, PAGE_SIZE);
	const filters = { ...parsed, page };
	const { results } = await db
		.prepare(
			`select receivables.id, full_name as clientName, ${RECEIVABLE_SERVICE_DATE_SQL} as serviceDate,
			${RECEIVABLE_TOTAL_SQL} as total, ${RECEIVABLE_BALANCE_SQL} as balance,
			${RECEIVABLE_VOID_SQL} as isVoid
			${source} order by ${orderBySql(parsed, LIST_SORTS)} limit ? offset ?`
		)
		.bind(...params, PAGE_SIZE, offset)
		.all<SummaryRow>();
	const freezeDay = await readFreezeDay(db);
	const receivables = results.map((row) => toSummary(row, freezeDay));
	return { receivables, hasRecords, total, pageCount, filters };
}

export const PICKER_SIZE = 50;

const pickerSchema = z.object({ text: optional(searchTextSchema) });

export type PickerOrder = {
	id: number;
	clientName: string;
	eventDate: string;
	orderTotal: number;
	balance: number;
};

export type PickerPage = { orders: PickerOrder[]; hasMore: boolean };

function pickerSearch(text: string | undefined): Clause | null {
	if (undefined === text) {
		return null;
	}
	const number = /^#?(\d+)$/.exec(text);
	if (null !== number) {
		return { sql: 'orders.id = ?', params: [Number(number[1])] };
	}
	const words = fold(text).split(/\s+/).filter(Boolean);
	return {
		sql: words.map(() => `${foldedSql('contacts.full_name')} like ? escape '\\'`).join(' and '),
		params: words.map(containing)
	};
}

type PickerRow = {
	id: number;
	client_name: string;
	event_date: string;
	order_total: number;
	balance: number;
};

function toPickerOrder(row: PickerRow): PickerOrder {
	return {
		id: row.id,
		clientName: row.client_name,
		eventDate: row.event_date,
		orderTotal: row.order_total,
		balance: row.balance
	};
}

export async function listBillableOrders(
	db: D1Database,
	input: unknown,
	actor: Actor | null
): Promise<PickerPage> {
	requireRole(actor, POLICIES.receivables);
	const parsed = pickerSchema.safeParse(input ?? {});
	if (!parsed.success) {
		return { orders: [], hasMore: false };
	}
	const search = pickerSearch(parsed.data.text);
	const { results } = await db
		.prepare(
			`select orders.id, contacts.full_name as client_name, orders.event_date,
			orders.order_total, ${BALANCE_DUE_SQL} as balance
			from (select * from orders where ${BILLABLE_ORDER_SQL}) as orders
			join contacts on contacts.id = orders.client_id
			where ${search?.sql ?? '1'}
			order by orders.event_date desc, orders.id desc limit ?`
		)
		.bind(...(search?.params ?? []), PICKER_SIZE + 1)
		.all<PickerRow>();
	return {
		orders: results.slice(0, PICKER_SIZE).map(toPickerOrder),
		hasMore: PICKER_SIZE < results.length
	};
}
