import { z } from 'zod';
import { addDays, getDayStartInstant } from '$lib/datetime';
import { fold } from '$lib/format';
import { POLICIES } from '$lib/roles';
import { hasAnyRole, requireRole, type Actor } from '../actor';
import { auditedInsert, auditedUpdate, nowInSeconds } from '../audit';
import { containing, foldedSql, optional, paginate, searchTextSchema, type Clause } from '../query';
import { fieldsRefusal, invalid, messageRefusal, type Refusal, type SaveResult } from '../result';

export const INVENTORY_COUNT_STATUSES = [
	'PENDING_APPROVAL',
	'APPROVED',
	'REJECTED',
	'REVERSED'
] as const;

export type InventoryCountStatus = (typeof INVENTORY_COUNT_STATUSES)[number];

const idSchema = z.number().int().positive();
const countedSchema = z
	.number('Escribe la cantidad')
	.int('La cantidad es un número entero')
	.min(0, 'La cantidad es 0 o más');

const AT_LEAST_ONE = 'Escribe la cantidad de al menos un producto';

function hasDistinctProducts(items: { product_id: number }[]): boolean {
	return new Set(items.map((item) => item.product_id)).size === items.length;
}

const ONCE_PER_COUNT = 'Ese producto ya está en el conteo';

export const inventoryItemsSchema = z
	.array(
		z.strictObject({
			product_id: idSchema,
			name: z.string().min(1),
			system_qty: z.number().int(),
			counted_qty: countedSchema,
			corrected_qty: countedSchema.optional(),
			removed: z.literal(true).optional(),
			applied: z.boolean().nullish()
		})
	)
	.min(1, AT_LEAST_ONE)
	.refine(hasDistinctProducts, ONCE_PER_COUNT);

export type InventoryItem = z.infer<typeof inventoryItemsSchema>[number];

function appliedQuantity(item: InventoryItem): number {
	return item.corrected_qty ?? item.counted_qty;
}

const editsSchema = z
	.array(
		z.union([
			z.strictObject({ product_id: idSchema, corrected_qty: countedSchema }),
			z.strictObject({ product_id: idSchema, removed: z.literal(true) })
		])
	)
	.refine(hasDistinctProducts, ONCE_PER_COUNT)
	.default([]);

type Edits = z.infer<typeof editsSchema>;

const countSchema = z.object({
	items: z
		.array(z.strictObject({ product_id: idSchema, counted_qty: countedSchema }))
		.min(1, AT_LEAST_ONE)
		.refine(hasDistinctProducts, ONCE_PER_COUNT)
});

type ProductNow = { id: number; name: string; total_quantity: number };

async function readProducts(
	db: D1Database,
	items: { product_id: number }[]
): Promise<Map<number, ProductNow>> {
	const { results } = await db
		.prepare(
			'select id, name, total_quantity from products where id in (select value from json_each(?))'
		)
		.bind(JSON.stringify(items.map((item) => item.product_id)))
		.all<ProductNow>();
	return new Map(results.map((product) => [product.id, product]));
}

async function resolveItems(
	db: D1Database,
	items: z.infer<typeof countSchema>['items']
): Promise<InventoryItem[] | Refusal> {
	const products = await readProducts(db, items);
	const errors: Record<string, string> = {};
	const resolved = items.map((item, index) => {
		const product = products.get(item.product_id);
		if (undefined === product) {
			errors[`items.${index}.product_id`] = 'Ese producto no existe';
		}
		return {
			product_id: item.product_id,
			name: product?.name ?? '',
			system_qty: product?.total_quantity ?? 0,
			counted_qty: item.counted_qty
		};
	});
	if (0 < Object.keys(errors).length) {
		return fieldsRefusal(errors);
	}
	return inventoryItemsSchema.parse(resolved);
}

export async function submitCount(
	db: D1Database,
	input: unknown,
	actor: Actor | null
): Promise<SaveResult<{ id: number }>> {
	requireRole(actor, POLICIES.inventoryCount);
	const parsed = countSchema.safeParse(input);
	if (!parsed.success) {
		return invalid(parsed.error);
	}
	const items = await resolveItems(db, parsed.data.items);
	if ('ok' in items) {
		return items;
	}
	const values = { status: 'PENDING_APPROVAL', inventory_items: JSON.stringify(items) };
	const write = { table: 'inventory_counts', entityType: 'INVENTORY_COUNT', actor, values };
	const results = await db.batch(auditedInsert(db, write));
	return { ok: true, id: results[0].meta.last_row_id };
}

export function isStale(item: InventoryItem, currentTotal: number): boolean {
	return item.system_qty !== currentTotal;
}

export type Overlap = { id: number; createdAt: number; createdBy: string; products: string[] };

export type ApprovalPreview = {
	changes: { product_id: number; name: string; from: number; to: number; isCorrected: boolean }[];
	stale: { product_id: number; name: string; system_qty: number; current: number }[];
	removed: { product_id: number; name: string }[];
	overlaps: Overlap[];
};

type Plan = ApprovalPreview & { items: InventoryItem[]; products: Map<number, ProductNow> };

async function findOverlaps(
	db: D1Database,
	items: InventoryItem[],
	countId: number | null
): Promise<Overlap[]> {
	const { results } = await db
		.prepare(
			"select * from inventory_counts where status = 'PENDING_APPROVAL' and id is not ? and exists (select 1 from json_each(inventory_items) where json_extract(value, '$.product_id') in (select value from json_each(?))) order by id"
		)
		.bind(countId, JSON.stringify(items.map((item) => item.product_id)))
		.all<CountRow>();
	const names = new Map(items.map((item) => [item.product_id, item.name]));
	return results.map((row) => ({
		id: row.id,
		createdAt: row.created_at,
		createdBy: row.created_by,
		products: parseItems(row).flatMap((item) => names.get(item.product_id) ?? [])
	}));
}

function editItems(items: InventoryItem[], edits: Edits): InventoryItem[] | Refusal {
	const byProduct = new Map(edits.map((edit) => [edit.product_id, edit]));
	if (edits.some((edit) => items.every((item) => item.product_id !== edit.product_id))) {
		return messageRefusal('Ese producto no está en el conteo');
	}
	return items.map((item) => {
		const edit = byProduct.get(item.product_id);
		if (undefined === edit) {
			return item;
		}
		if ('removed' in edit) {
			return { ...item, removed: true };
		}
		return edit.corrected_qty === item.counted_qty
			? item
			: { ...item, corrected_qty: edit.corrected_qty };
	});
}

const pick = (item: InventoryItem) => ({ product_id: item.product_id, name: item.name });

function changesOf(
	items: InventoryItem[],
	current: (item: InventoryItem) => number
): ApprovalPreview['changes'] {
	return items
		.filter((item) => item.applied && appliedQuantity(item) !== current(item))
		.map((item) => ({
			...pick(item),
			from: current(item),
			to: appliedQuantity(item),
			isCorrected: undefined !== item.corrected_qty
		}));
}

async function planApproval(
	db: D1Database,
	items: InventoryItem[],
	countId: number | null
): Promise<Plan> {
	const kept = items.filter((item) => !item.removed);
	const [products, overlaps] = await Promise.all([
		readProducts(db, items),
		findOverlaps(db, kept, countId)
	]);
	const current = (item: InventoryItem) => products.get(item.product_id)?.total_quantity ?? 0;
	const isSkippedStale = (item: InventoryItem) => !item.removed && isStale(item, current(item));
	const planned = items.map((item) => ({
		...item,
		applied: !item.removed && !isStale(item, current(item))
	}));
	return {
		items: planned,
		products,
		changes: changesOf(planned, current),
		stale: planned
			.filter(isSkippedStale)
			.map((item) => ({ ...pick(item), system_qty: item.system_qty, current: current(item) })),
		removed: planned.filter((item) => item.removed).map(pick),
		overlaps
	};
}

function staleCorrection({ items, stale }: Plan): Refusal | null {
	const corrected = items.find(
		(item) =>
			undefined !== item.corrected_qty &&
			stale.some((other) => other.product_id === item.product_id)
	);
	return undefined === corrected
		? null
		: messageRefusal(`${corrected.name} está desactualizado: solo se puede eliminar`);
}

type CountRow = {
	id: number;
	status: InventoryCountStatus;
	inventory_items: string;
	review_note: string | null;
	reviewed_by: string | null;
	reviewed_at: number | null;
	reversal_reason: string | null;
	reversed_by: string | null;
	reversed_at: number | null;
	created_at: number;
	created_by: string;
};

function parseItems(row: CountRow): InventoryItem[] {
	return inventoryItemsSchema.parse(JSON.parse(row.inventory_items));
}

const countIdSchema = z.coerce.number().int().positive();

const noteSchema = z
	.string()
	.trim()
	.nullish()
	.transform((note) => note || null);

const reviewSchema = z.object({ id: countIdSchema, note: noteSchema });

const approvalSchema = reviewSchema.extend({ edits: editsSchema });

async function findPending(db: D1Database, id: number): Promise<CountRow | Refusal> {
	const row = await db
		.prepare('select * from inventory_counts where id = ?')
		.bind(id)
		.first<CountRow>();
	if (null === row) {
		return messageRefusal('Ese conteo no existe');
	}
	return 'PENDING_APPROVAL' === row.status ? row : messageRefusal('Ese conteo ya fue revisado');
}

async function planReview(db: D1Database, row: CountRow, edits: Edits): Promise<Plan | Refusal> {
	const items = editItems(parseItems(row), edits);
	if ('ok' in items) {
		return items;
	}
	const plan = await planApproval(db, items, row.id);
	return staleCorrection(plan) ?? plan;
}

export async function previewApproval(
	db: D1Database,
	input: unknown,
	actor: Actor | null
): Promise<ApprovalPreview | Refusal> {
	requireRole(actor, POLICIES.inventoryReview);
	const byId = z.object({ id: countIdSchema, edits: editsSchema }).safeParse(input);
	if (byId.success) {
		const row = await findPending(db, byId.data.id);
		if ('ok' in row) {
			return row;
		}
		const plan = await planReview(db, row, byId.data.edits);
		return 'ok' in plan ? plan : toPreview(plan);
	}
	const parsed = countSchema.safeParse(input);
	if (!parsed.success) {
		return invalid(parsed.error);
	}
	const items = await resolveItems(db, parsed.data.items);
	return 'ok' in items ? items : toPreview(await planApproval(db, items, null));
}

function toPreview({ changes, stale, removed, overlaps }: Plan): ApprovalPreview {
	return { changes, stale, removed, overlaps };
}

type Review = {
	row: CountRow;
	status: 'APPROVED' | 'REJECTED';
	note: string | null;
	items?: InventoryItem[];
};

function reviewStatements(db: D1Database, actor: Actor, review: Review): D1PreparedStatement[] {
	const { row, status, note, items } = review;
	const current = {
		status: row.status,
		inventory_items: row.inventory_items,
		review_note: row.review_note,
		reviewed_by: row.reviewed_by,
		reviewed_at: row.reviewed_at
	};
	const changes = {
		status,
		inventory_items: items
			? JSON.stringify(inventoryItemsSchema.parse(items))
			: row.inventory_items,
		review_note: note,
		reviewed_by: actor.username,
		reviewed_at: nowInSeconds()
	};
	const write = { table: 'inventory_counts', entityType: 'INVENTORY_COUNT', id: row.id };
	return auditedUpdate(db, {
		...write,
		actor,
		action: status,
		current,
		changes,
		reason: note ?? undefined
	});
}

function adjustmentStatements(
	db: D1Database,
	actor: Actor,
	{
		items,
		products,
		quantity
	}: Pick<Plan, 'items' | 'products'> & { quantity: (item: InventoryItem) => number }
): D1PreparedStatement[] {
	return items
		.filter((item) => item.applied)
		.flatMap((item) =>
			auditedUpdate(db, {
				table: 'products',
				entityType: 'PRODUCT',
				action: 'INVENTORY_ADJUSTED',
				actor,
				id: item.product_id,
				current: { total_quantity: products.get(item.product_id)?.total_quantity ?? 0 },
				changes: { total_quantity: quantity(item) }
			})
		);
}

const NOTHING_APPLIED =
	'Ningún producto se aplica: todos están desactualizados o eliminados. Este conteo solo se puede rechazar';

async function approve(
	db: D1Database,
	{ row, note, edits }: { row: CountRow; note: string | null; edits: Edits },
	actor: Actor
): Promise<SaveResult<{ id: number }>> {
	const plan = await planReview(db, row, edits);
	if ('ok' in plan) {
		return plan;
	}
	if (plan.items.every((item) => !item.applied)) {
		return messageRefusal(NOTHING_APPLIED);
	}
	await db.batch([
		...reviewStatements(db, actor, { row, status: 'APPROVED', note, items: plan.items }),
		...adjustmentStatements(db, actor, { ...plan, quantity: appliedQuantity })
	]);
	return { ok: true, id: row.id };
}

export async function approveCount(
	db: D1Database,
	input: unknown,
	actor: Actor | null
): Promise<SaveResult<{ id: number }>> {
	requireRole(actor, POLICIES.inventoryReview);
	const parsed = approvalSchema.safeParse(input);
	if (!parsed.success) {
		return invalid(parsed.error);
	}
	const { id, note, edits } = parsed.data;
	const row = await findPending(db, id);
	return 'ok' in row ? row : approve(db, { row, note, edits }, actor);
}

export async function rejectCount(
	db: D1Database,
	input: unknown,
	actor: Actor | null
): Promise<SaveResult<{ id: number }>> {
	requireRole(actor, POLICIES.inventoryReview);
	const parsed = reviewSchema.safeParse(input);
	if (!parsed.success) {
		return invalid(parsed.error);
	}
	const row = await findPending(db, parsed.data.id);
	if ('ok' in row) {
		return row;
	}
	await db.batch(reviewStatements(db, actor, { row, status: 'REJECTED', note: parsed.data.note }));
	return { ok: true, id: row.id };
}

type ReversibleRow = CountRow & { approval: number | null };

function findReversible(db: D1Database, id: number): Promise<ReversibleRow | null> {
	return db
		.prepare(
			"select inventory_counts.*, (select max(id) from events where entity_type = 'INVENTORY_COUNT' and entity_id = inventory_counts.id and action = 'APPROVED') as approval from inventory_counts where id = ?"
		)
		.bind(id)
		.first<ReversibleRow>();
}

async function reversalBlock(db: D1Database, row: ReversibleRow): Promise<string | null> {
	if ('APPROVED' !== row.status || null === row.approval) {
		return 'Solo se revierte un conteo aprobado';
	}
	const applied = parseItems(row).filter((item) => item.applied);
	const moved = await db
		.prepare(
			`select value as product_id from json_each(?1) as mine where exists (
				select 1 from events join incidents on incidents.id = events.entity_id, json_each(incidents.incident_items) as item
				where events.id > ?2 and events.entity_type = 'INCIDENT' and events.action in ('CREATED', 'REVERSED')
				and json_extract(item.value, '$.product_id') = mine.value and json_extract(item.value, '$.outcome') in ('LOST', 'UNRECOVERABLE')
			) or exists (
				select 1 from events join inventory_counts on inventory_counts.id = events.entity_id, json_each(inventory_counts.inventory_items) as item
				where events.id > ?2 and events.entity_type = 'INVENTORY_COUNT' and events.action = 'APPROVED'
				and json_extract(item.value, '$.product_id') = mine.value and json_extract(item.value, '$.applied') = 1
			) limit 1`
		)
		.bind(JSON.stringify(applied.map((item) => item.product_id)), row.approval)
		.first<{ product_id: number }>();
	const name = applied.find((item) => item.product_id === moved?.product_id)?.name;
	return undefined === name
		? null
		: `${name} ya tuvo otro movimiento de inventario después de este conteo`;
}

const reversalSchema = z.object({
	id: countIdSchema,
	reason: z.string('Escribe el motivo').trim().min(1, 'Escribe el motivo')
});

async function reversalStatements(
	db: D1Database,
	actor: Actor,
	{ row, reason }: { row: CountRow; reason: string }
): Promise<D1PreparedStatement[]> {
	const items = parseItems(row);
	const current = {
		status: row.status,
		reversal_reason: null,
		reversed_by: null,
		reversed_at: null
	};
	const changes = {
		status: 'REVERSED',
		reversal_reason: reason,
		reversed_by: actor.username,
		reversed_at: nowInSeconds()
	};
	const write = { table: 'inventory_counts', entityType: 'INVENTORY_COUNT', action: 'REVERSED' };
	return [
		...auditedUpdate(db, { ...write, actor, id: row.id, current, changes, reason }),
		...adjustmentStatements(db, actor, {
			items,
			products: await readProducts(db, items),
			quantity: (item) => item.system_qty
		})
	];
}

export async function reverseCount(
	db: D1Database,
	input: unknown,
	actor: Actor | null
): Promise<SaveResult<{ id: number }>> {
	requireRole(actor, POLICIES.inventoryReview);
	const parsed = reversalSchema.safeParse(input);
	if (!parsed.success) {
		return invalid(parsed.error);
	}
	const { id, reason } = parsed.data;
	const row = await findReversible(db, id);
	if (null === row) {
		return messageRefusal('Ese conteo no existe');
	}
	const block = await reversalBlock(db, row);
	if (null !== block) {
		return messageRefusal(block);
	}
	await db.batch(await reversalStatements(db, actor, { row, reason }));
	return { ok: true, id };
}

export type CountSummary = {
	id: number;
	status: InventoryCountStatus;
	createdAt: number;
	createdBy: string;
	productCount: number;
	staleCount: number;
	overlapIds: number[];
};

type ParsedCount = { row: CountRow; items: InventoryItem[] };

async function pendingFlags(
	db: D1Database,
	pending: ParsedCount[]
): Promise<Map<number, Pick<CountSummary, 'staleCount' | 'overlapIds'>>> {
	const products = await readProducts(
		db,
		pending.flatMap(({ items }) => items)
	);
	const current = (item: InventoryItem) => products.get(item.product_id)?.total_quantity ?? 0;
	const shares = (mine: InventoryItem[], theirs: InventoryItem[]) =>
		mine.some((item) => theirs.some((other) => other.product_id === item.product_id));
	return new Map(
		pending.map(({ row, items }) => [
			row.id,
			{
				staleCount: items.filter((item) => isStale(item, current(item))).length,
				overlapIds: pending
					.filter((other) => other.row.id !== row.id && shares(items, other.items))
					.map((other) => other.row.id)
			}
		])
	);
}

export const COUNTS_PAGE_SIZE = 20;

const countsFiltersSchema = z.object({
	from: optional(z.iso.date()),
	to: optional(z.iso.date()),
	text: optional(searchTextSchema),
	status: optional(z.enum(INVENTORY_COUNT_STATUSES)),
	page: z.coerce.number().int().min(1).catch(1)
});

export type CountsFilters = z.output<typeof countsFiltersSchema>;

export type CountsPage = {
	filters: CountsFilters;
	counts: CountSummary[];
	total: number;
	pageCount: number;
};

function countsClauses({ from, to, text, status }: CountsFilters): Clause[] {
	const words = undefined === text ? [] : fold(text).split(/\s+/).filter(Boolean);
	const candidates: (Clause | null)[] = [
		from ? { sql: 'created_at >= ?', params: [getDayStartInstant(from)] } : null,
		to ? { sql: 'created_at < ?', params: [getDayStartInstant(addDays(to, 1))] } : null,
		status ? { sql: 'status = ?', params: [status] } : null,
		...words.map((word) => ({
			sql: `${foldedSql('created_by')} like ? escape '\\' or exists (
				select 1 from json_each(inventory_counts.inventory_items)
				where ${foldedSql("json_extract(value, '$.name')")} like ? escape '\\')`,
			params: [containing(word), containing(word)]
		}))
	];
	return candidates.filter((clause) => null !== clause);
}

async function summarize(db: D1Database, rows: CountRow[]): Promise<CountSummary[]> {
	const counts = rows.map((row) => ({ row, items: parseItems(row) }));
	const flags = await pendingFlags(
		db,
		counts.filter(({ row }) => 'PENDING_APPROVAL' === row.status)
	);
	return counts.map(({ row, items }) => ({
		id: row.id,
		status: row.status,
		createdAt: row.created_at,
		createdBy: row.created_by,
		productCount: items.length,
		...(flags.get(row.id) ?? { staleCount: 0, overlapIds: [] })
	}));
}

export async function listCounts(
	db: D1Database,
	input: unknown,
	actor: Actor | null
): Promise<CountsPage> {
	requireRole(actor, POLICIES.inventoryCount);
	const filters = countsFiltersSchema.parse(input ?? {});
	const clauses = countsClauses(filters);
	const where = clauses.map((clause) => `(${clause.sql})`).join(' and ') || '1';
	const params = clauses.flatMap((clause) => clause.params);
	const counted = await db
		.prepare(`select count(*) as total from inventory_counts where ${where}`)
		.bind(...params)
		.first<{ total: number }>();
	const total = counted!.total;
	const { page, pageCount, offset } = paginate(total, filters.page, COUNTS_PAGE_SIZE);
	const { results } = await db
		.prepare(
			`select * from inventory_counts where ${where}
			order by status = 'PENDING_APPROVAL' desc, id desc limit ? offset ?`
		)
		.bind(...params, COUNTS_PAGE_SIZE, offset)
		.all<CountRow>();
	return { filters: { ...filters, page }, counts: await summarize(db, results), total, pageCount };
}

export type CountDetail = {
	id: number;
	status: InventoryCountStatus;
	items: InventoryItem[];
	createdAt: number;
	createdBy: string;
	reviewNote: string | null;
	reviewedBy: string | null;
	reviewedAt: number | null;
	reversalReason: string | null;
	reversedBy: string | null;
	reversedAt: number | null;
	preview: ApprovalPreview | null;
	reversalBlock: string | null;
	allows: { review: boolean };
};

export async function getCount(
	db: D1Database,
	input: unknown,
	actor: Actor | null
): Promise<CountDetail | null> {
	requireRole(actor, POLICIES.inventoryCount);
	const review = hasAnyRole(actor, POLICIES.inventoryReview);
	const parsed = countIdSchema.safeParse(input);
	const row = parsed.success ? await findReversible(db, parsed.data) : null;
	if (null === row) {
		return null;
	}
	const items = parseItems(row);
	return {
		id: row.id,
		status: row.status,
		items,
		createdAt: row.created_at,
		createdBy: row.created_by,
		reviewNote: row.review_note,
		reviewedBy: row.reviewed_by,
		reviewedAt: row.reviewed_at,
		reversalReason: row.reversal_reason,
		reversedBy: row.reversed_by,
		reversedAt: row.reversed_at,
		...(await reviewOnly(db, row, review)),
		allows: { review }
	};
}

async function reviewOnly(
	db: D1Database,
	row: ReversibleRow,
	review: boolean
): Promise<Pick<CountDetail, 'preview' | 'reversalBlock'>> {
	if (!review) {
		return { preview: null, reversalBlock: null };
	}
	return {
		preview:
			'PENDING_APPROVAL' === row.status
				? toPreview(await planApproval(db, parseItems(row), row.id))
				: null,
		reversalBlock: 'APPROVED' === row.status ? await reversalBlock(db, row) : null
	};
}

export type SuggestedProduct = {
	product_id: number;
	name: string;
	total_quantity: number;
	recoverable: number;
	order_ids: number[];
};

const SUGGESTED_SQL = `with verified as (
		select json_extract(item.value, '$.product_id') as product_id, max(events.id) as approval
		from inventory_counts join events on events.entity_type = 'INVENTORY_COUNT' and events.entity_id = inventory_counts.id and events.action = 'APPROVED', json_each(inventory_counts.inventory_items) as item
		where inventory_counts.status = 'APPROVED' and json_extract(item.value, '$.applied') = 1
		group by 1
	), pending as (
		select json_extract(item.value, '$.product_id') as product_id, json_extract(item.value, '$.qty') as qty, incidents.order_id
		from incidents join events on events.entity_type = 'INCIDENT' and events.entity_id = incidents.id and events.action = 'CREATED', json_each(incidents.incident_items) as item
		left join verified on verified.product_id = json_extract(item.value, '$.product_id')
		where incidents.status = 'ACTIVE' and json_extract(item.value, '$.outcome') = 'RECOVERABLE' and events.id > coalesce(verified.approval, 0)
	)
	select products.id as product_id, products.name, products.total_quantity, sum(pending.qty) as recoverable, json_group_array(distinct pending.order_id) as order_ids
	from pending join products on products.id = pending.product_id
	group by products.id order by products.name`;

export async function getSuggestedProducts(
	db: D1Database,
	actor: Actor | null
): Promise<SuggestedProduct[]> {
	requireRole(actor, POLICIES.inventoryCount);
	const { results } = await db
		.prepare(SUGGESTED_SQL)
		.all<Omit<SuggestedProduct, 'order_ids'> & { order_ids: string }>();
	return results.map((row) => ({
		...row,
		order_ids: z
			.array(z.number())
			.parse(JSON.parse(row.order_ids))
			.sort((left, right) => left - right)
	}));
}

export async function getUnitsOnRent(
	db: D1Database,
	actor: Actor | null
): Promise<Record<number, number>> {
	requireRole(actor, POLICIES.inventoryCount);
	const { results } = await db
		.prepare(
			`select json_extract(line.value, '$.product_id') as product_id, sum(json_extract(line.value, '$.qty')) as qty
			from orders, json_each(orders.order_items) as line
			left join orders as original on original.id = json_extract(orders.attributes, '$.parent_order_id')
			where orders.status in ('OUT_FOR_DELIVERY', 'DELIVERED', 'OUT_FOR_PICKUP')
			and json_extract(line.value, '$.product_id') > 0
			and (original.id is null or original.status not in ('DELIVERED', 'OUT_FOR_PICKUP'))
			group by 1`
		)
		.all<{ product_id: number; qty: number }>();
	return Object.fromEntries(results.map((row) => [row.product_id, row.qty]));
}

export type CountableProduct = { product_id: number; name: string; total_quantity: number };

export async function listCountableProducts(
	db: D1Database,
	actor: Actor | null
): Promise<CountableProduct[]> {
	requireRole(actor, POLICIES.inventoryCount);
	const { results } = await db
		.prepare(
			'select id as product_id, name, total_quantity from products where active = 1 order by name collate nocase'
		)
		.all<CountableProduct>();
	return results;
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
