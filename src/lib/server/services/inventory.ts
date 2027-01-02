import { z } from 'zod';
import { POLICIES } from '#lib/roles.ts';
import { hasAnyRole, refusedFor, requireRole, type Actor } from '../actor';
import { auditedInsert, auditedUpdate, nowInSeconds } from '../audit';
import { invalid, messageRefusal, type Refusal, type SaveResult } from '../result';
import { sortByName, sortByNumberThenName, sortByTextThenName } from '#lib/catalog.ts';
import { pageOfList, sortFields } from '../query';
import { setStock, STOCK_FIXED } from './stock';
import { CATEGORIES, matchesSearch, type Category } from './products';

export const PRODUCT_COUNT_STATUSES = ['PENDING', 'APPROVED', 'REJECTED'] as const;

export type ProductCountStatus = (typeof PRODUCT_COUNT_STATUSES)[number];

const wholeSchema = z.number().int().min(0);

export const countDetailsSchema = z.strictObject({
	quantity: wholeSchema,
	note: z
		.string()
		.trim()
		.transform((note) => note || undefined)
		.optional(),
	counter_name: z.string().min(1),
	snapshot: z.strictObject({
		stock: z.number().int(),
		on_rent: wholeSchema,
		lost: wholeSchema,
		unrecoverable: wholeSchema,
		recoverable: wholeSchema
	}),
	reviewer_name: z.string().min(1).optional(),
	rejection_note: z
		.string()
		.trim()
		.transform((note) => note || undefined)
		.optional()
});

export type CountDetails = z.output<typeof countDetailsSchema>;

export type CountTap = 'count' | 'edit' | 'review' | 'none';

export function tapOf(pending: { isOwn: boolean } | null, isReviewer: boolean): CountTap {
	if (null === pending) {
		return 'count';
	}
	if (isReviewer) {
		return 'review';
	}
	return pending.isOwn ? 'edit' : 'none';
}

const sheetFiltersSchema = z.object({
	search: z.string().trim().catch(''),
	category: z.enum(CATEGORIES).optional().catch(undefined),
	...sortFields(['name', 'stock', 'quantity', 'counter', 'sentAt', 'note']),
	page: z.coerce.number().int().min(1).catch(1)
});

export type CountSheetFilters = z.output<typeof sheetFiltersSchema>;

export type CountSheetRow = {
	id: number;
	name: string;
	category: Category;
	variantGroup: string | null;
	variantName: string | null;
	stock: number;
	approved: { quantity: number; counter: string; note: string | null; sentAt: number } | null;
	pending: { quantity: number; counter: string; isOwn: boolean } | null;
	isRejected: boolean;
	tap: CountTap;
};

export type CountSheet = {
	products: CountSheetRow[];
	hasRecords: boolean;
	total: number;
	pageCount: number;
	filters: CountSheetFilters;
};

type SheetProductRow = {
	id: number;
	name: string;
	category: Category;
	variant_group: string | null;
	variant_name: string | null;
	total_quantity: number;
};

type SheetCountRow = {
	id: number;
	product_id: number;
	status: ProductCountStatus;
	details: string;
	created_at: number;
	created_by: string;
};

const SHEET_PRODUCTS_SQL =
	'select id, name, category, variant_group, variant_name, total_quantity from products where active = 1';

const SHEET_COUNTS_SQL = `select id, product_id, status, details, created_at, created_by from product_counts
	where status = 'PENDING'
	or id in (select max(id) from product_counts where status = 'APPROVED' group by product_id)
	or id in (select max(id) from product_counts group by product_id)`;

function groupByProduct(rows: SheetCountRow[]): Map<number, SheetCountRow[]> {
	const grouped = new Map<number, SheetCountRow[]>();
	for (const row of rows) {
		grouped.set(row.product_id, [...(grouped.get(row.product_id) ?? []), row]);
	}
	return grouped;
}

function readDetails(row: SheetCountRow): CountDetails {
	return countDetailsSchema.parse(JSON.parse(row.details));
}

function approvedOf(row: SheetCountRow | undefined): CountSheetRow['approved'] {
	if (undefined === row) {
		return null;
	}
	const details = readDetails(row);
	return {
		quantity: details.quantity,
		counter: details.counter_name,
		note: details.note ?? null,
		sentAt: row.created_at
	};
}

function pendingOf(row: SheetCountRow | undefined, actor: Actor): CountSheetRow['pending'] {
	if (undefined === row) {
		return null;
	}
	const details = readDetails(row);
	return {
		quantity: details.quantity,
		counter: details.counter_name,
		isOwn: row.created_by === actor.username
	};
}

function sheetRow(
	product: SheetProductRow,
	counts: SheetCountRow[],
	reader: { actor: Actor; isReviewer: boolean }
): CountSheetRow {
	const pending = pendingOf(
		counts.find((row) => 'PENDING' === row.status),
		reader.actor
	);
	const latest = counts.reduce<SheetCountRow | null>(
		(last, row) => (null === last || last.id < row.id ? row : last),
		null
	);
	return {
		id: product.id,
		name: product.name,
		category: product.category,
		variantGroup: product.variant_group,
		variantName: product.variant_name,
		stock: product.total_quantity,
		approved: approvedOf(counts.find((row) => 'APPROVED' === row.status)),
		pending,
		isRejected: 'REJECTED' === latest?.status,
		tap: tapOf(pending, reader.isReviewer)
	};
}

function sortSheet(rows: CountSheetRow[], filters: CountSheetFilters): CountSheetRow[] {
	const direction = filters.direction ?? 'asc';
	const by = {
		stock: () => sortByNumberThenName(rows, direction, (row) => row.stock),
		quantity: () => sortByNumberThenName(rows, direction, (row) => row.approved?.quantity ?? -1),
		counter: () => sortByTextThenName(rows, direction, (row) => row.approved?.counter ?? ''),
		sentAt: () => sortByNumberThenName(rows, direction, (row) => row.approved?.sentAt ?? -1),
		note: () => sortByTextThenName(rows, direction, (row) => row.approved?.note ?? '')
	};
	return filters.sort && 'name' !== filters.sort ? by[filters.sort]() : sortByName(rows, direction);
}

function isOnSheet(product: SheetProductRow, filters: CountSheetFilters): boolean {
	const name = {
		name: product.name,
		variantGroup: product.variant_group,
		variantName: product.variant_name
	};
	return (
		(undefined === filters.category || product.category === filters.category) &&
		matchesSearch(name, filters.search)
	);
}

export async function listCountSheet(
	db: D1Database,
	input: unknown,
	actor: Actor | null
): Promise<CountSheet> {
	requireRole(actor, POLICIES.inventoryCount);
	const filters = sheetFiltersSchema.parse(input ?? {});
	const [products, counts] = await Promise.all([
		db.prepare(SHEET_PRODUCTS_SQL).all<SheetProductRow>(),
		db.prepare(SHEET_COUNTS_SQL).all<SheetCountRow>()
	]);
	const byProduct = groupByProduct(counts.results);
	const isReviewer = hasAnyRole(actor, POLICIES.inventoryReview);
	const rows = products.results
		.filter((product) => isOnSheet(product, filters))
		.map((product) => sheetRow(product, byProduct.get(product.id) ?? [], { actor, isReviewer }));
	const { items, total, page, pageCount } = pageOfList(sortSheet(rows, filters), filters.page);
	return {
		products: items,
		hasRecords: 0 < products.results.length,
		total,
		pageCount,
		filters: { ...filters, page }
	};
}

export async function getUnitsOnRent(
	db: D1Database,
	actor: Actor | null,
	productId: number | null = null
): Promise<Record<number, number>> {
	requireRole(actor, POLICIES.inventoryCount);
	const { results } = await db
		.prepare(
			`select json_extract(line.value, '$.product_id') as product_id, sum(json_extract(line.value, '$.qty')) as qty
			from orders, json_each(orders.order_items) as line
			left join orders as original on original.id = json_extract(orders.attributes, '$.parent_order_id')
			where orders.status in ('OUT_FOR_DELIVERY', 'DELIVERED', 'OUT_FOR_PICKUP')
			and json_extract(line.value, '$.product_id') > 0
			and (?1 is null or json_extract(line.value, '$.product_id') = ?1)
			and (original.id is null or original.status not in ('DELIVERED', 'OUT_FOR_PICKUP'))
			group by 1`
		)
		.bind(productId)
		.all<{ product_id: number; qty: number }>();
	return Object.fromEntries(results.map((row) => [row.product_id, row.qty]));
}

const NO_PENDING = 'Este producto no tiene un conteo pendiente';
const ALREADY_PENDING = 'Este producto ya tiene un conteo pendiente';
const NOT_PENDING = 'Este conteo ya fue revisado';
const ONLY_COUNTER = 'Solo quien contó puede editar este conteo';
const NO_PRODUCT = 'Ese producto no existe o está inactivo';

type Counted = { status: ProductCountStatus; created_by: string };

function editReason(count: Counted | null, actor: Actor): string | null {
	if (null === count) {
		return NO_PENDING;
	}
	if ('PENDING' !== count.status) {
		return NOT_PENDING;
	}
	return count.created_by === actor.username ? null : ONLY_COUNTER;
}

function reviewReason(count: Counted | null): string | null {
	if (null === count) {
		return NO_PENDING;
	}
	return 'PENDING' === count.status ? null : NOT_PENDING;
}

export type Novedades = { lost: number; unrecoverable: number; recoverable: number };

export type CountSnapshot = CountDetails['snapshot'];

export type CountHistoryRow = {
	id: number;
	sentAt: number;
	counter: string;
	quantity: number;
	status: ProductCountStatus;
	rejectionNote: string | null;
};

export type CountSheetProduct = {
	id: number;
	name: string;
	stock: number;
	approved: NonNullable<CountSheetRow['approved']> | null;
	onRent: number;
	novedades: Novedades;
	pending: {
		id: number;
		quantity: number;
		note: string | null;
		counter: string;
		sentAt: number;
		snapshot: CountSnapshot;
		isOwn: boolean;
	} | null;
	history: CountHistoryRow[];
	allows: Record<'count' | 'edit' | 'approve' | 'reject', string | null>;
};

const NOVEDADES_SQL = `select
		coalesce(sum(json_extract(item.value, '$.qty')) filter (where json_extract(item.value, '$.outcome') = 'LOST'), 0) as lost,
		coalesce(sum(json_extract(item.value, '$.qty')) filter (where json_extract(item.value, '$.outcome') = 'UNRECOVERABLE'), 0) as unrecoverable,
		coalesce(sum(json_extract(item.value, '$.qty')) filter (where json_extract(item.value, '$.outcome') = 'RECOVERABLE'), 0) as recoverable
	from incidents, json_each(incidents.incident_items) as item
	where incidents.status = 'ACTIVE'
		and json_extract(item.value, '$.product_id') = ?1
		and coalesce(json_extract(item.value, '$.reported_at'), incidents.created_at) > coalesce((
			select max(approval.created_at) from events as approval
			join product_counts on product_counts.id = approval.entity_id
			where approval.entity_type = 'PRODUCT_COUNT' and approval.action = 'APPROVED'
				and product_counts.product_id = ?1
		), 0)`;

const COUNTS_OF_PRODUCT_SQL =
	'select id, product_id, status, details, created_at, created_by from product_counts where product_id = ?';

async function readNovedades(db: D1Database, productId: number): Promise<Novedades> {
	const row = await db.prepare(NOVEDADES_SQL).bind(productId).first<Novedades>();
	return row ?? { lost: 0, unrecoverable: 0, recoverable: 0 };
}

async function readSnapshot(
	db: D1Database,
	actor: Actor,
	{ productId, stock }: { productId: number; stock: number }
): Promise<CountSnapshot> {
	const [onRent, novedades] = await Promise.all([
		getUnitsOnRent(db, actor, productId),
		readNovedades(db, productId)
	]);
	return { stock, on_rent: onRent[productId] ?? 0, ...novedades };
}

async function readProduct(
	db: D1Database,
	productId: number
): Promise<{ name: string; stock: number; active: boolean } | null> {
	const row = await db
		.prepare('select name, total_quantity, active from products where id = ?')
		.bind(productId)
		.first<{ name: string; total_quantity: number; active: number }>();
	return row ? { name: row.name, stock: row.total_quantity, active: 1 === row.active } : null;
}

export const countIdSchema = z.coerce.number().int().positive();

const QUANTITY_REFUSED = 'Escribe un número entero de 0 o más';

const quantitySchema = z.preprocess(
	(value) => ('string' === typeof value && /^\s*\d+\s*$/.test(value) ? Number(value) : value),
	z.number(QUANTITY_REFUSED).int(QUANTITY_REFUSED).min(0, QUANTITY_REFUSED)
);

const noteSchema = z.string().nullish();

const sendSchema = z.object({
	productId: countIdSchema,
	quantity: quantitySchema,
	note: noteSchema
});

const editSchema = z.object({ id: countIdSchema, quantity: quantitySchema, note: noteSchema });

export async function findCountSheetProduct(
	db: D1Database,
	rawProductId: unknown,
	actor: Actor | null
): Promise<CountSheetProduct | null> {
	const productId = countIdSchema.safeParse(rawProductId);
	return productId.success ? getCountSheetProduct(db, { productId: productId.data }, actor) : null;
}

export async function getCountSheetProduct(
	db: D1Database,
	input: { productId: number },
	actor: Actor | null
): Promise<CountSheetProduct | null> {
	requireRole(actor, POLICIES.inventoryCount);
	const product = await readProduct(db, input.productId);
	if (null === product || !product.active) {
		return null;
	}
	const [counts, onRent, novedades] = await Promise.all([
		db
			.prepare(`${COUNTS_OF_PRODUCT_SQL} order by id desc`)
			.bind(input.productId)
			.all<SheetCountRow>(),
		getUnitsOnRent(db, actor, input.productId),
		readNovedades(db, input.productId)
	]);
	return {
		id: input.productId,
		name: product.name,
		stock: product.stock,
		onRent: onRent[input.productId] ?? 0,
		novedades,
		...countsOf(counts.results, actor)
	};
}

function allowsOf(pending: SheetCountRow | null, actor: Actor): CountSheetProduct['allows'] {
	const reviewer = refusedFor(actor, POLICIES.inventoryReview, reviewReason(pending));
	return {
		count: null === pending ? null : ALREADY_PENDING,
		edit: editReason(pending, actor),
		approve: reviewer,
		reject: reviewer
	};
}

function countsOf(
	rows: SheetCountRow[],
	actor: Actor
): Pick<CountSheetProduct, 'approved' | 'pending' | 'history' | 'allows'> {
	const pendingRow = rows.find((row) => 'PENDING' === row.status) ?? null;
	return {
		approved: approvedOf(rows.find((row) => 'APPROVED' === row.status)),
		pending: pendingRow ? pendingDetail(pendingRow, actor) : null,
		history: rows.slice(0, 5).map(historyOf),
		allows: allowsOf(pendingRow, actor)
	};
}

function pendingDetail(
	row: SheetCountRow,
	actor: Actor
): NonNullable<CountSheetProduct['pending']> {
	const details = readDetails(row);
	return {
		id: row.id,
		quantity: details.quantity,
		note: details.note ?? null,
		counter: details.counter_name,
		sentAt: row.created_at,
		snapshot: details.snapshot,
		isOwn: row.created_by === actor.username
	};
}

function historyOf(row: SheetCountRow): CountHistoryRow {
	const details = readDetails(row);
	return {
		id: row.id,
		sentAt: row.created_at,
		counter: details.counter_name,
		quantity: details.quantity,
		status: row.status,
		rejectionNote: details.rejection_note ?? null
	};
}

async function counterName(db: D1Database, actor: Actor): Promise<string> {
	if (null === actor.employeeId) {
		return actor.username;
	}
	const row = await db
		.prepare(
			'select contacts.full_name from employees join contacts on contacts.id = employees.contact_id where employees.id = ?'
		)
		.bind(actor.employeeId)
		.first<{ full_name: string }>();
	return row?.full_name ?? actor.username;
}

const ALREADY_PENDING_REFUSAL = (): Refusal => messageRefusal(ALREADY_PENDING);

async function batchUnlessAlreadyPending(
	db: D1Database,
	statements: D1PreparedStatement[]
): Promise<D1Result[] | null> {
	try {
		return await db.batch(statements);
	} catch (error) {
		if (String(error).includes('UNIQUE constraint failed')) {
			return null;
		}
		throw error;
	}
}

async function checkSendable(
	db: D1Database,
	productId: number
): Promise<{ stock: number } | Refusal> {
	const product = await readProduct(db, productId);
	if (null === product || !product.active) {
		return messageRefusal(NO_PRODUCT);
	}
	const pending = await db
		.prepare("select 1 as found from product_counts where product_id = ? and status = 'PENDING'")
		.bind(productId)
		.first();
	return null === pending ? { stock: product.stock } : ALREADY_PENDING_REFUSAL();
}

export async function submitCount(
	db: D1Database,
	input: unknown,
	actor: Actor | null
): Promise<SaveResult<{ id: number }>> {
	requireRole(actor, POLICIES.inventoryCount);
	const parsed = sendSchema.safeParse(input);
	if (!parsed.success) {
		return invalid(parsed.error);
	}
	const { productId, quantity, note } = parsed.data;
	const sendable = await checkSendable(db, productId);
	if ('ok' in sendable) {
		return sendable;
	}
	const details = countDetailsSchema.parse({
		quantity,
		note: note ?? undefined,
		counter_name: await counterName(db, actor),
		snapshot: await readSnapshot(db, actor, { productId, stock: sendable.stock })
	});
	const values = { product_id: productId, status: 'PENDING', details: JSON.stringify(details) };
	const write = { table: 'product_counts', entityType: 'PRODUCT_COUNT', actor, values };
	const results = await batchUnlessAlreadyPending(db, auditedInsert(db, write));
	return null === results
		? ALREADY_PENDING_REFUSAL()
		: { ok: true, id: results[0].meta.last_row_id };
}

async function retakenDetails(
	db: D1Database,
	actor: Actor,
	{ row, quantity, note }: { row: SheetCountRow; quantity: number; note: string | null | undefined }
): Promise<CountDetails | Refusal> {
	const product = await readProduct(db, row.product_id);
	if (null === product || !product.active) {
		return messageRefusal(NO_PRODUCT);
	}
	const snapshot = await readSnapshot(db, actor, {
		productId: row.product_id,
		stock: product.stock
	});
	return countDetailsSchema.parse({
		...readDetails(row),
		quantity,
		note: note ?? undefined,
		snapshot
	});
}

function stillPendingGuard(db: D1Database, id: number, createdBy?: string): D1PreparedStatement {
	const ownerCheck = undefined === createdBy ? '' : ' or created_by <> ?';
	const bindings = undefined === createdBy ? [id] : [id, createdBy];
	return db
		.prepare(
			`update product_counts set status = null where id = ? and (status <> 'PENDING'${ownerCheck})`
		)
		.bind(...bindings);
}

async function batchWhileStillPending(
	db: D1Database,
	statements: D1PreparedStatement[]
): Promise<boolean> {
	try {
		await db.batch(statements);
		return true;
	} catch (error) {
		if (String(error).includes('NOT NULL constraint failed: product_counts.status')) {
			return false;
		}
		throw error;
	}
}

function readCount(db: D1Database, id: number): Promise<SheetCountRow | null> {
	return db
		.prepare(
			'select id, product_id, status, details, created_at, created_by from product_counts where id = ?'
		)
		.bind(id)
		.first<SheetCountRow>();
}

function editStatements(
	db: D1Database,
	{ row, actor, details }: { row: SheetCountRow; actor: Actor; details: CountDetails }
): D1PreparedStatement[] {
	return auditedUpdate(db, {
		table: 'product_counts',
		entityType: 'PRODUCT_COUNT',
		actor,
		id: row.id,
		current: { details: row.details },
		changes: { details: JSON.stringify(details) },
		jsonColumns: ['details']
	});
}

export async function editCount(
	db: D1Database,
	input: unknown,
	actor: Actor | null
): Promise<SaveResult> {
	requireRole(actor, POLICIES.inventoryCount);
	const parsed = editSchema.safeParse(input);
	if (!parsed.success) {
		return invalid(parsed.error);
	}
	const { id, quantity, note } = parsed.data;
	const row = await readCount(db, id);
	const reason = editReason(row, actor);
	if (null !== reason || null === row) {
		return messageRefusal(reason ?? NO_PENDING);
	}
	const details = await retakenDetails(db, actor, { row, quantity, note });
	if ('ok' in details) {
		return details;
	}
	const statements = editStatements(db, { row, actor, details });
	if (0 === statements.length) {
		return { ok: true };
	}
	const isSaved = await batchWhileStillPending(db, [
		stillPendingGuard(db, id, actor.username),
		...statements
	]);
	return isSaved ? { ok: true } : messageRefusal(NOT_PENDING);
}

const reviewSchema = z.object({ id: countIdSchema });

const rejectSchema = z.object({ id: countIdSchema, note: noteSchema });

function reviewUpdate(db: D1Database, { row, actor, status }: ReviewOf, details: CountDetails) {
	return auditedUpdate(db, {
		table: 'product_counts',
		entityType: 'PRODUCT_COUNT',
		actor,
		id: row.id,
		action: status,
		current: { status: row.status, reviewed_by: null, reviewed_at: null, details: row.details },
		changes: {
			status,
			reviewed_by: actor.username,
			reviewed_at: nowInSeconds(),
			details: JSON.stringify(details)
		},
		jsonColumns: ['details']
	});
}

async function review(db: D1Database, input: ReviewOf): Promise<D1PreparedStatement[]> {
	const { row, actor, status, note } = input;
	const details = countDetailsSchema.parse({
		...readDetails(row),
		reviewer_name: await counterName(db, actor),
		rejection_note: note ?? undefined
	});
	const stock =
		'APPROVED' === status
			? await setStock(db, actor, {
					productId: row.product_id,
					quantity: details.quantity,
					reason: STOCK_FIXED
				})
			: [];
	return [...reviewUpdate(db, input, details), ...stock];
}

type ReviewOf = {
	row: SheetCountRow;
	actor: Actor;
	status: 'APPROVED' | 'REJECTED';
	note?: string | null;
};

async function reviewPending(
	db: D1Database,
	{ id, actor, status, note }: Omit<ReviewOf, 'row'> & { id: number }
): Promise<SaveResult<{ id: number }>> {
	const row = await readCount(db, id);
	const reason = reviewReason(row);
	if (null !== reason || null === row) {
		return messageRefusal(reason ?? NO_PENDING);
	}
	const isSaved = await batchWhileStillPending(db, [
		stillPendingGuard(db, id),
		...(await review(db, { row, actor, status, note }))
	]);
	return isSaved ? { ok: true, id } : messageRefusal(NOT_PENDING);
}

export async function approveCount(
	db: D1Database,
	input: unknown,
	actor: Actor | null
): Promise<SaveResult<{ id: number }>> {
	requireRole(actor, POLICIES.inventoryReview);
	const parsed = reviewSchema.safeParse(input);
	if (!parsed.success) {
		return invalid(parsed.error);
	}
	return reviewPending(db, { id: parsed.data.id, actor, status: 'APPROVED' });
}

export async function rejectCount(
	db: D1Database,
	input: unknown,
	actor: Actor | null
): Promise<SaveResult<{ id: number }>> {
	requireRole(actor, POLICIES.inventoryReview);
	const parsed = rejectSchema.safeParse(input);
	if (!parsed.success) {
		return invalid(parsed.error);
	}
	return reviewPending(db, { ...parsed.data, actor, status: 'REJECTED' });
}

const RESERVING_STATUSES = [
	'CONFIRMED',
	'PICKED',
	'OUT_FOR_DELIVERY',
	'DELIVERED',
	'OUT_FOR_PICKUP'
] as const;

export const HELD_LINES_SQL = `with recursive days(day) as (
		select ?1 union all select date(day, '+1 day') from days where day < ?2
	),
	held(order_id, product_id, day, qty) as (
		select orders.id, json_extract(item.value, '$.product_id'), days.day,
			cast(json_extract(item.value, '$.qty') as integer)
		from days
		join orders on orders.delivery_date <= days.day and orders.pickup_date >= days.day
		join json_each(orders.order_items) as item
		where orders.status in (${RESERVING_STATUSES.map((status) => `'${status}'`).join(', ')})
			and orders.id is not ?3
	)`;

const AVAILABILITY_SQL = `${HELD_LINES_SQL},
	reserved(product_id, day, qty) as (
		select product_id, day, sum(qty) from held group by 1, 2
	)
	select products.id as productId,
		min(products.total_quantity - coalesce(reserved.qty, 0)) as available
	from products
	join days
	left join reserved on reserved.product_id = products.id and reserved.day = days.day
	where ?4 is null or products.id in (select value from json_each(?4))
	group by products.id`;

export type Availability = { productId: number; available: number };

export type AvailabilityRange = {
	delivery_date: string;
	pickup_date: string;
	order_id: number | null;
	product_ids: number[] | null;
};

export async function queryAvailability(
	db: D1Database,
	range: AvailabilityRange
): Promise<Availability[]> {
	const { results } = await db
		.prepare(AVAILABILITY_SQL)
		.bind(
			range.delivery_date,
			range.pickup_date,
			range.order_id,
			null === range.product_ids ? null : JSON.stringify(range.product_ids)
		)
		.all<Availability>();
	return results;
}
