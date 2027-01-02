import { z } from 'zod';
import { resolve } from '$app/paths';
import { addDays, getDayStartInstant, getMonthRange, getTodaysDate } from '#lib/datetime.ts';
import { fold } from '#lib/format.ts';
import { EVENT_ACTION_LABELS, EVENT_ENTITY_TYPE_LABELS } from '#lib/labels.ts';
import { isOtherProduct } from '#lib/orders.ts';
import { POLICIES } from '#lib/roles.ts';
import { requireRole, type Actor } from '../actor';
import { eventFieldsSchema } from '../audit';
import {
	getThisWeek,
	optional,
	orderBySql,
	PAGE_SIZE,
	paginate,
	sortFields,
	type Clause
} from '../query';
import { type CashConcept } from './cash';
import { HELD_LINES_SQL } from './inventory';
import { DAMAGE_CHARGED_SQL } from './order-money';
import type { OrderStatus } from './orders';

export const EVENT_ENTITY_TYPES = [
	'ORDER',
	'QUOTE',
	'CONTACT',
	'PRODUCT',
	'USER',
	'EMPLOYEE',
	'TIMESHEET',
	'PAYROLL_RUN',
	'CASH_MOVEMENT',
	'CASH_HANDOVER',
	'RECEIVABLE',
	'INCIDENT',
	'INVENTORY_COUNT',
	'PRODUCT_COUNT',
	'NOTE',
	'SETTINGS'
] as const;

export type EventEntityType = (typeof EVENT_ENTITY_TYPES)[number];

export const EVENT_ACTIONS = [
	'CREATED',
	'EDITED',
	'RESCHEDULED',
	'STATUS_CHANGED',
	'STATUS_CORRECTED',
	'CANCELLED',
	'CONVERTED',
	'PAID',
	'REVERSED',
	'CLEARED',
	'INVENTORY_ADJUSTED',
	'RECEIVABLE_LINKED',
	'DEPOSIT_RECEIVED',
	'PASSWORD_SET',
	'LOGIN',
	'LOGIN_FAILED',
	'LOGOUT'
] as const;

export type EventAction = (typeof EVENT_ACTIONS)[number];

const auditLogSchema = z.object({
	from: optional(z.iso.date()),
	to: optional(z.iso.date()),
	username: optional(z.string().min(1)),
	entityType: optional(z.enum(EVENT_ENTITY_TYPES)),
	action: optional(z.enum(EVENT_ACTIONS)),
	...sortFields(['date', 'user', 'action', 'entity']),
	page: z.coerce.number().int().min(1).catch(1)
});

export type AuditLogFilters = z.output<typeof auditLogSchema>;

type FieldValue = string | number | null;

export type FieldChange = { column: string; before: FieldValue; after: FieldValue };

export type RecordLink = { href: string; label: string };

export type AuditEvent = {
	id: number;
	createdAt: number;
	username: string;
	entityType: string;
	entityId: number | null;
	entityKey: string | null;
	action: string;
	changes: FieldChange[];
	reason: string | null;
	ip: string | null;
	userAgent: string | null;
	link: RecordLink | null;
};

export type AuditLog = {
	events: AuditEvent[];
	hasRecords: boolean;
	total: number;
	pageCount: number;
	filters: AuditLogFilters;
	usernames: string[];
};

function auditLogClauses({ from, to, username, entityType, action }: AuditLogFilters): Clause[] {
	const candidates: (Clause | null)[] = [
		from ? { sql: 'created_at >= ?', params: [getDayStartInstant(from)] } : null,
		to ? { sql: 'created_at < ?', params: [getDayStartInstant(addDays(to, 1))] } : null,
		username ? { sql: 'actor_username = ?', params: [username] } : null,
		entityType ? { sql: 'entity_type = ?', params: [entityType] } : null,
		action ? { sql: 'action = ?', params: [action] } : null
	];
	return candidates.filter((clause) => null !== clause);
}

const RECORD_NAME_SQL = `case entity_type
	when 'CONTACT' then (select full_name from contacts where id = events.entity_id)
	when 'PRODUCT' then (select name from products where id = events.entity_id)
	when 'USER' then (select username from users where id = events.entity_id)
	when 'EMPLOYEE' then (select contacts.full_name from employees
		join contacts on contacts.id = employees.contact_id where employees.id = events.entity_id)
	end`;

const RECORD_PAGES = {
	ORDER: ['/(app)/pedidos/[id]', '#'],
	QUOTE: ['/(app)/cotizaciones/[id]', 'Cotización #'],
	RECEIVABLE: ['/(app)/cuentas-de-cobro/[id]', 'CC Nº '],
	CONTACT: ['/(app)/contactos/[id]', null],
	PRODUCT: ['/(app)/productos/[id]', null],
	USER: ['/(app)/logins/[id]', null],
	EMPLOYEE: ['/(app)/personal/[id]', null]
} as const;

function hasRecordPage(type: string): type is keyof typeof RECORD_PAGES {
	return type in RECORD_PAGES;
}

function linkOf(row: EventRow): RecordLink | null {
	if (!hasRecordPage(row.entity_type) || null === row.entity_id) {
		return null;
	}
	const [routeId, prefix] = RECORD_PAGES[row.entity_type];
	const id = String(row.entity_id);
	const label = null === prefix ? (row.record_name ?? id) : `${prefix}${id}`;
	return { href: resolve(routeId, { id }), label };
}

function parseFields(json: string | null): Record<string, FieldValue> {
	return null === json ? {} : eventFieldsSchema.parse(JSON.parse(json));
}

function diffEvent(beforeJson: string | null, afterJson: string | null): FieldChange[] {
	const before = parseFields(beforeJson);
	const after = parseFields(afterJson);
	const columns = [...new Set([...Object.keys(after), ...Object.keys(before)])];
	return columns.map((column) => ({
		column,
		before: before[column] ?? null,
		after: after[column] ?? null
	}));
}

type EventRow = {
	id: number;
	created_at: number;
	actor_username: string;
	entity_type: string;
	entity_id: number | null;
	entity_key: string | null;
	action: string;
	before: string | null;
	after: string | null;
	reason: string | null;
	ip: string | null;
	user_agent: string | null;
	record_name: string | null;
};

function toAuditEvent(row: EventRow): AuditEvent {
	return {
		id: row.id,
		createdAt: row.created_at,
		username: row.actor_username,
		entityType: row.entity_type,
		entityId: row.entity_id,
		entityKey: row.entity_key,
		action: row.action,
		changes: diffEvent(row.before, row.after),
		reason: row.reason,
		ip: row.ip,
		userAgent: row.user_agent,
		link: linkOf(row)
	};
}

async function countEvents(db: D1Database, where: string, params: Clause['params']) {
	const count = await db
		.prepare(
			`select count(*) as total, exists (select 1 from events) as has_records
			from events where ${where}`
		)
		.bind(...params)
		.first<{ total: number; has_records: number }>();
	return { total: count?.total ?? 0, hasRecords: 1 === count?.has_records };
}

function rankByLabel(column: string, labels: Record<string, string>): string {
	const ranked = Object.keys(labels).toSorted((left, right) =>
		labels[left].localeCompare(labels[right], 'es')
	);
	return `case ${column} ${ranked.map((key, rank) => `when '${key}' then ${rank}`).join(' ')} else ${ranked.length} end`;
}

const AUDIT_SORTS = {
	columns: {
		date: 'created_at',
		user: 'actor_username collate nocase',
		action: rankByLabel('action', EVENT_ACTION_LABELS),
		entity: rankByLabel('entity_type', EVENT_ENTITY_TYPE_LABELS)
	},
	latestFirst: 'date',
	idSql: 'id'
} as const;

async function listUsernames(db: D1Database): Promise<string[]> {
	const { results } = await db
		.prepare('select distinct actor_username as username from events order by actor_username')
		.all<{ username: string }>();
	return results.map(({ username }) => username);
}

async function readEvents(
	db: D1Database,
	query: { where: string; params: Clause['params']; filters: AuditLogFilters; offset: number }
): Promise<AuditEvent[]> {
	const { where, params, filters, offset } = query;
	const { results } = await db
		.prepare(
			`select id, created_at, actor_username, entity_type, entity_id, entity_key, action, before,
			after, reason, ip, user_agent, ${RECORD_NAME_SQL} as record_name
			from events where ${where} order by ${orderBySql(filters, AUDIT_SORTS)} limit ? offset ?`
		)
		.bind(...params, PAGE_SIZE, offset)
		.all<EventRow>();
	return results.map(toAuditEvent);
}

export async function getAuditLog(
	db: D1Database,
	input: unknown,
	actor: Actor | null
): Promise<AuditLog> {
	requireRole(actor, POLICIES.reports);
	const parsed = auditLogSchema.parse(input ?? {});
	const clauses = auditLogClauses(parsed);
	const where = clauses.map((clause) => `(${clause.sql})`).join(' and ') || '1';
	const params = clauses.flatMap((clause) => clause.params);
	const [{ total, hasRecords }, usernames] = await Promise.all([
		countEvents(db, where, params),
		listUsernames(db)
	]);
	const { page, pageCount, offset } = paginate(total, parsed.page, PAGE_SIZE);
	const filters = { ...parsed, page };
	const events = await readEvents(db, { where, params, filters, offset });
	return { events, hasRecords, total, pageCount, filters, usernames };
}

const dateRangeSchema = z.object({
	from: optional(z.iso.date()),
	to: optional(z.iso.date())
});

export type SubLendingOrder = {
	id: number;
	clientName: string;
	deliveryDate: string;
	pickupDate: string;
	quantity: number;
};

export type SubLendingProduct = {
	productId: number;
	name: string;
	owned: number;
	held: number;
	missing: number;
	worstDay: string;
	orders: SubLendingOrder[];
};

export type SubLending = { from: string; to: string; products: SubLendingProduct[] };

type HeldRow = {
	day: string;
	productId: number;
	name: string;
	owned: number;
	orderId: number;
	clientName: string;
	deliveryDate: string;
	pickupDate: string;
	quantity: number;
};

const SUB_LENDING_SQL = `${HELD_LINES_SQL}
	select held.day, held.product_id as productId, products.name, products.total_quantity as owned,
		held.order_id as orderId, json_extract(orders.client_attributes, '$.name') as clientName,
		orders.delivery_date as deliveryDate, orders.pickup_date as pickupDate, sum(held.qty) as quantity
	from held
	join products on products.id = held.product_id
	join orders on orders.id = held.order_id
	group by held.product_id, held.day, held.order_id
	order by held.day`;

type Day = { day: string; held: number; rows: HeldRow[] };

function findWorstDay(rows: HeldRow[]): Day {
	const days = new Map<string, Day>();
	for (const row of rows) {
		const day = days.get(row.day) ?? { day: row.day, held: 0, rows: [] };
		day.held += row.quantity;
		day.rows.push(row);
		days.set(row.day, day);
	}
	return [...days.values()].reduce((worst, day) => (day.held > worst.held ? day : worst));
}

function toShortProduct(rows: HeldRow[]): SubLendingProduct | null {
	const worst = findWorstDay(rows);
	const { productId, name, owned } = worst.rows[0];
	if (worst.held <= owned) {
		return null;
	}
	const orders = worst.rows
		.map((row) => ({
			id: row.orderId,
			clientName: row.clientName,
			deliveryDate: row.deliveryDate,
			pickupDate: row.pickupDate,
			quantity: row.quantity
		}))
		.sort((first, second) => second.quantity - first.quantity || first.id - second.id);
	return {
		productId,
		name,
		owned,
		held: worst.held,
		missing: worst.held - owned,
		worstDay: worst.day,
		orders
	};
}

export async function getSubLending(
	db: D1Database,
	input: unknown,
	actor: Actor | null
): Promise<SubLending> {
	requireRole(actor, POLICIES.orders);
	const parsed = dateRangeSchema.parse(input ?? {});
	const today = getTodaysDate();
	const [from, to] = [parsed.from ?? today, parsed.to ?? today].sort();
	const { results } = await db.prepare(SUB_LENDING_SQL).bind(from, to, null).all<HeldRow>();
	const byProduct = Map.groupBy(results, (row) => row.productId);
	const products = [...byProduct.values()]
		.map(toShortProduct)
		.filter((product) => null !== product)
		.sort(
			(first, second) =>
				second.missing - first.missing || first.name.localeCompare(second.name, 'es')
		);
	return { from, to, products };
}

export type ProductToReadyOrder = {
	orderId: number;
	clientName: string;
	time: string | null;
	isMarked: boolean;
	qty: number;
};

export type ProductToReady = { key: string; name: string; qty: number };

export type ProductsToReady = {
	from: string;
	to: string;
	totals: ProductToReady[];
	days: {
		date: string;
		products: (ProductToReady & { orders: ProductToReadyOrder[] })[];
	}[];
};

const TO_READY_STATUSES = [
	'CONFIRMED',
	'PICKED',
	'OUT_FOR_DELIVERY'
] as const satisfies OrderStatus[];

const TO_READY_SQL = `select orders.delivery_date as date, orders.id as orderId,
		json_extract(orders.client_attributes, '$.name') as clientName,
		json_extract(orders.delivery_attributes, '$.time') as time,
		json_extract(orders.delivery_attributes, '$.driver_set') is not null as isMarked,
		json_extract(item.value, '$.product_id') as productId,
		json_extract(item.value, '$.name') as name,
		cast(json_extract(item.value, '$.qty') as integer) as qty
	from orders
	join json_each(orders.order_items) as item
	where orders.delivery_date between ?1 and ?2
		and orders.status in (${TO_READY_STATUSES.map((status) => `'${status}'`).join(', ')})
	order by orders.delivery_date, time is null, time, orders.id`;

type ToReadyRow = Omit<ProductToReadyOrder, 'isMarked'> & {
	isMarked: number;
	date: string;
	productId: number;
	name: string;
};

function productKey(row: ToReadyRow): string {
	return isOtherProduct({ product_id: row.productId }) ? `otro:${row.name}` : `${row.productId}`;
}

function byFoldedName(first: { name: string }, second: { name: string }): number {
	return fold(first.name).localeCompare(fold(second.name), 'es');
}

function groupProducts(rows: ToReadyRow[]) {
	return [...Map.groupBy(rows, productKey)]
		.map(([key, productRows]) => {
			const orders = [...Map.groupBy(productRows, (row) => row.orderId).values()].map(
				(orderRows) => ({
					orderId: orderRows[0].orderId,
					clientName: orderRows[0].clientName,
					time: orderRows[0].time,
					isMarked: 1 === orderRows[0].isMarked,
					qty: orderRows.reduce((sum, row) => sum + row.qty, 0)
				})
			);
			const qty = orders.reduce((sum, order) => sum + order.qty, 0);
			return { key, name: productRows[0].name, qty, orders };
		})
		.sort(byFoldedName);
}

export async function getProductsToReady(
	db: D1Database,
	input: unknown,
	actor: Actor | null
): Promise<ProductsToReady> {
	requireRole(actor, POLICIES.productsToReady);
	const parsed = dateRangeSchema.parse(input ?? {});
	const week = getThisWeek();
	const [from, to] = [parsed.from ?? week.from, parsed.to ?? week.to].sort();
	const { results } = await db.prepare(TO_READY_SQL).bind(from, to).all<ToReadyRow>();
	const totals = groupProducts(results).map(({ key, name, qty }) => ({ key, name, qty }));
	const days = [...Map.groupBy(results, (row) => row.date)].map(([date, dayRows]) => ({
		date,
		products: groupProducts(dayRows)
	}));
	return { from, to, totals, days };
}

const profitAndLossSchema = z.object({
	from: optional(z.iso.date()),
	to: optional(z.iso.date())
});

const PROFIT_AND_LOSS_CONCEPTS = {
	collected: ['INSTALLMENT', 'INSTALLMENT_REFUND', 'CANCELLATION_FEE'],
	otherIncome: ['OTHER_INCOME'],
	damageCharges: ['DAMAGE_CHARGE'],
	transport: ['TRANSPORT_EXPENSE', 'CARRIER_PAYMENT'],
	supplies: ['SUPPLIES_EXPENSE'],
	salaries: ['PAYROLL'],
	rent: ['RENT'],
	other: ['OTHER_EXPENSE']
} as const satisfies Record<string, readonly CashConcept[]>;

export type ProfitAndLossLine = { amount: number; concepts: CashConcept[] };

export type ProfitAndLoss = {
	from: string;
	to: string;
	income: {
		collected: ProfitAndLossLine;
		otherIncome: ProfitAndLossLine;
		damageCharges: ProfitAndLossLine & { orderCount: number };
		total: number;
	};
	expenses: {
		transport: ProfitAndLossLine & { transportExpenses: number; carrierPayments: number };
		supplies: ProfitAndLossLine;
		salaries: ProfitAndLossLine & { weekCount: number };
		rent: ProfitAndLossLine;
		other: ProfitAndLossLine;
		total: number;
	};
	result: number;
	sold: { count: number; rental: number; transport: number; total: number };
	losses: {
		products: {
			productId: number;
			name: string;
			units: number;
			cost: number | null;
			total: number;
		}[];
		total: number;
		withoutCost: number;
	};
	uncollected: {
		orders: {
			orderId: number;
			clientName: string;
			loss: number;
			charged: number;
			uncollected: number;
		}[];
		total: number;
		orderCount: number;
	};
};

const READ_CONCEPTS = Object.values(PROFIT_AND_LOSS_CONCEPTS).flat();

async function sumByConcept(db: D1Database, from: string, to: string) {
	const { results } = await db
		.prepare(
			`select concept, sum(amount) as amount from cash_movements
			where movement_date between ? and ? and concept in (${READ_CONCEPTS.map(() => '?').join(', ')})
			group by concept`
		)
		.bind(from, to, ...READ_CONCEPTS)
		.all<{ concept: CashConcept; amount: number }>();
	const sums = new Map(results.map(({ concept, amount }) => [concept, amount]));
	return (concept: CashConcept) => sums.get(concept) ?? 0;
}

const NET_LINKS_SQL = `select entity_id from cash_movements
	where concept = ? and movement_date between ? and ?
	group by entity_id having sum(amount) <> 0`;

async function countDamagedOrders(db: D1Database, from: string, to: string): Promise<number> {
	const row = await db
		.prepare(`select count(*) as total from (${NET_LINKS_SQL})`)
		.bind('DAMAGE_CHARGE', from, to)
		.first<{ total: number }>();
	return row?.total ?? 0;
}

async function countPayrollWeeks(db: D1Database, from: string, to: string): Promise<number> {
	const row = await db
		.prepare(
			`select count(distinct payroll_runs.period_start) as total from (${NET_LINKS_SQL}) paid
			join payroll_runs on payroll_runs.id = paid.entity_id`
		)
		.bind('PAYROLL', from, to)
		.first<{ total: number }>();
	return row?.total ?? 0;
}

async function sumSold(db: D1Database, from: string, to: string): Promise<ProfitAndLoss['sold']> {
	const row = await db
		.prepare(
			`select count(*) as count, coalesce(sum(order_total - transport_cost), 0) as rental,
				coalesce(sum(transport_cost), 0) as transport, coalesce(sum(order_total), 0) as total
			from orders where delivery_date between ? and ? and status <> 'CANCELLED'`
		)
		.bind(from, to)
		.first<ProfitAndLoss['sold']>();
	return row ?? { count: 0, rental: 0, transport: 0, total: 0 };
}

const LOST_UNITS_SQL = `select incidents.order_id,
		coalesce(json_extract(item.value, '$.responsible'), incidents.responsible_party) as responsible_party,
		json_extract(item.value, '$.product_id') as product_id, json_extract(item.value, '$.qty') as qty
	from incidents join orders on orders.id = incidents.order_id, json_each(incidents.incident_items) as item
	where incidents.status = 'ACTIVE' and orders.delivery_date between ?1 and ?2
	and json_extract(item.value, '$.outcome') in ('LOST', 'UNRECOVERABLE')`;

const REPLACEMENT_COST_SQL = `json_extract(products.attributes, '$.replacement_cost')`;

async function sumLosses(
	db: D1Database,
	from: string,
	to: string
): Promise<ProfitAndLoss['losses']> {
	const { results } = await db
		.prepare(
			`select products.id as productId, products.name, sum(lost.qty) as units,
				${REPLACEMENT_COST_SQL} as cost, coalesce(sum(lost.qty) * ${REPLACEMENT_COST_SQL}, 0) as total
			from (${LOST_UNITS_SQL}) lost join products on products.id = lost.product_id
			group by products.id order by total desc, products.name`
		)
		.bind(from, to)
		.all<ProfitAndLoss['losses']['products'][number]>();
	return {
		products: results,
		total: results.reduce((sum, product) => sum + product.total, 0),
		withoutCost: results.filter((product) => null === product.cost).length
	};
}

async function sumUncollected(
	db: D1Database,
	from: string,
	to: string
): Promise<ProfitAndLoss['uncollected']> {
	const { results } = await db
		.prepare(
			`select orders.id as orderId, json_extract(orders.client_attributes, '$.name') as clientName,
				sum(lost.qty * coalesce(${REPLACEMENT_COST_SQL}, 0)) as loss, ${DAMAGE_CHARGED_SQL} as charged
			from (${LOST_UNITS_SQL}) lost join products on products.id = lost.product_id
			join orders on orders.id = lost.order_id
			where lost.responsible_party = 'CLIENT'
			group by orders.id order by orders.id`
		)
		.bind(from, to)
		.all<{ orderId: number; clientName: string; loss: number; charged: number }>();
	const orders = results.map((order) => ({
		...order,
		uncollected: Math.max(0, order.loss - order.charged)
	}));
	return {
		orders,
		total: orders.reduce((sum, order) => sum + order.uncollected, 0),
		orderCount: orders.filter((order) => order.uncollected > 0).length
	};
}

type SumOf = (concept: CashConcept) => number;

function totalOf(lines: Record<string, ProfitAndLossLine>): number {
	return Object.values(lines).reduce((sum, line) => sum + line.amount, 0);
}

function lineOf(sumOf: SumOf, line: keyof typeof PROFIT_AND_LOSS_CONCEPTS): ProfitAndLossLine {
	const concepts = [...PROFIT_AND_LOSS_CONCEPTS[line]];
	return { amount: concepts.reduce((sum, concept) => sum + sumOf(concept), 0), concepts };
}

function incomeOf(sumOf: SumOf, damagedOrders: number): ProfitAndLoss['income'] {
	const lines = {
		collected: lineOf(sumOf, 'collected'),
		otherIncome: lineOf(sumOf, 'otherIncome'),
		damageCharges: { ...lineOf(sumOf, 'damageCharges'), orderCount: damagedOrders }
	};
	return { ...lines, total: totalOf(lines) };
}

function expensesOf(sumOf: SumOf, payrollWeeks: number): ProfitAndLoss['expenses'] {
	const lines = {
		transport: {
			...lineOf(sumOf, 'transport'),
			transportExpenses: sumOf('TRANSPORT_EXPENSE'),
			carrierPayments: sumOf('CARRIER_PAYMENT')
		},
		supplies: lineOf(sumOf, 'supplies'),
		salaries: { ...lineOf(sumOf, 'salaries'), weekCount: payrollWeeks },
		rent: lineOf(sumOf, 'rent'),
		other: lineOf(sumOf, 'other')
	};
	return { ...lines, total: totalOf(lines) };
}

export async function getProfitAndLoss(
	db: D1Database,
	input: unknown,
	actor: Actor | null
): Promise<ProfitAndLoss> {
	requireRole(actor, POLICIES.reports);
	const parsed = profitAndLossSchema.parse(input ?? {});
	const month = getMonthRange(getTodaysDate());
	const from = parsed.from ?? month.start;
	const to = parsed.to ?? month.end;
	const [sumOf, damagedOrders, payrollWeeks, sold, losses, uncollected] = await Promise.all([
		sumByConcept(db, from, to),
		countDamagedOrders(db, from, to),
		countPayrollWeeks(db, from, to),
		sumSold(db, from, to),
		sumLosses(db, from, to),
		sumUncollected(db, from, to)
	]);
	const income = incomeOf(sumOf, damagedOrders);
	const expenses = expensesOf(sumOf, payrollWeeks);
	const result = income.total + expenses.total;
	return { from, to, income, expenses, result, sold, losses, uncollected };
}
