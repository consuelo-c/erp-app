// Physical counts: a partial count of what the company owns, sent by whoever counts and applied
// only when `ADMIN` or `MANAGER` approves it. Sending touches no product.

import { z } from 'zod';
import { POLICIES } from '$lib/roles';
import { requireRole, type Actor } from '../actor';
import { auditedInsert, auditedUpdate, nowInSeconds } from '../audit';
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

// SQLite validates nothing: checked on write and on read. `system_qty` is `total_quantity` when
// counted, negative included; `applied` stays unset until a review decides it. The reviewer's
// edits sit beside what was counted, never over it: `corrected_qty` only on a row they changed,
// `removed` on a row they deleted.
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

/** What approving sets an applied item's product to: the reviewer's correction, else the count. */
function appliedQuantity(item: InventoryItem): number {
	return item.corrected_qty ?? item.counted_qty;
}

// The reviewer's edits to a pending count, per product: a corrected quantity or its removal.
// Rejecting reads none of them.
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

// What the count screen sends, its blank rows already left out: the name and the system's
// quantity come from the catalog, never from the form.
const countSchema = z.object({
	items: z
		.array(z.strictObject({ product_id: idSchema, counted_qty: countedSchema }))
		.min(1, AT_LEAST_ONE)
		.refine(hasDistinctProducts, ONCE_PER_COUNT)
});

type ProductNow = { id: number; name: string; total_quantity: number };

// Each item's product as it is now, by id.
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

// Each item's name frozen and `system_qty` snapshotted from the catalog now. An inactive product
// counts: the suggested list still shows one with a recoverable incident.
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

/**
 * Sends a count `PENDING_APPROVAL`, open to everyone who counts. It changes no product: approving
 * applies it. Once sent it's never edited nor withdrawn.
 */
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

/**
 * The only rule for a stale item: its product's `total_quantity` changed since it was counted, so
 * applying the counted total now would undo that change.
 */
export function isStale(item: InventoryItem, currentTotal: number): boolean {
	return item.system_qty !== currentTotal;
}

/** Another pending count sharing products with this one: a warning, never a block. */
export type Overlap = { id: number; createdAt: number; createdBy: string; products: string[] };

export type ApprovalPreview = {
	/** Each applied item that changes its product: `from` → `to`, and whether the reviewer set `to`. */
	changes: { product_id: number; name: string; from: number; to: number; isCorrected: boolean }[];
	/** Each item approval skips: what the system said when counted, and what it says now. */
	stale: { product_id: number; name: string; system_qty: number; current: number }[];
	/** Each item the reviewer deleted: never applied. */
	removed: { product_id: number; name: string }[];
	overlaps: Overlap[];
};

type Plan = ApprovalPreview & { items: InventoryItem[]; products: Map<number, ProductNow> };

// The other pending counts (every one when `countId` is null) sharing products with `items`, each
// naming those products.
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

// The count's items with the reviewer's edits on them. A correction equal to what was counted
// changes nothing, so it isn't kept.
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

// Each applied item that moves its product off `current`.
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

// What approving would do to `items` now: each one applied, or skipped as removed or stale against
// the current totals. A removed item doesn't overlap.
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

// A stale item is only removable: its figure was counted before a later change, so a correction
// to it would apply a quantity nobody counted against the current stock.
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

// «Nota» is optional on both approving and rejecting: a blank one is none.
const noteSchema = z
	.string()
	.trim()
	.nullish()
	.transform((note) => note || null);

const reviewSchema = z.object({ id: countIdSchema, note: noteSchema });

const approvalSchema = reviewSchema.extend({ edits: editsSchema });

// Only a pending count is reviewed: an approved, rejected or reversed one is read-only.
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

// A pending count's plan with the reviewer's edits on it, or why it can't be approved as edited.
async function planReview(db: D1Database, row: CountRow, edits: Edits): Promise<Plan | Refusal> {
	const items = editItems(parseItems(row), edits);
	if ('ok' in items) {
		return items;
	}
	const plan = await planApproval(db, items, row.id);
	return staleCorrection(plan) ?? plan;
}

/**
 * What approving would apply, skip and overlap, for its confirmation: a pending count by `id`,
 * with the reviewer's `edits`, or, for «Guardar y aprobar», the `items` about to be sent. A missing
 * or reviewed count, or a correction to a stale item, is refused.
 */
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

// The review's own columns, logged as APPROVED or REJECTED with the note as the event's reason.
// Rejecting leaves the items as sent: no `applied` on them.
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

// Each applied item's product set to `quantity(item)`: auditedUpdate writes nothing for one that
// already says so.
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

// ponytail: read-then-write, so whatever moves a product between the read and the batch is lost:
// two counts sharing a product, approved at once, both pass the stale check and the second one
// overwrites the first instead of being skipped; an incident reported meanwhile is overwritten too
// (`reportIncident` also writes an absolute total). The same count approved twice only repeats its
// events. One manager reviews at a time; a conditional `update` per product if that ever changes.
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

/**
 * Approves a pending count, `ADMIN` and `MANAGER` only, with the reviewer's `edits`: its removed
 * and stale items are skipped (`applied: false`) and every other one sets its product's
 * `total_quantity` to its corrected quantity, else what was counted. A stale item only takes a
 * removal. A count whose items are all stale or removed can only be rejected. The count, its
 * adjustments and their events go in one batch.
 */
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

/** Rejects a pending count as it was sent, `ADMIN` and `MANAGER` only: no product changes. */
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

/**
 * «Guardar y aprobar»: `ADMIN` or `MANAGER` counting sends the count and approves it, with them as
 * reviewer. Two writes, each its own batch, like a payroll draft and its payment: should approval
 * be refused, the count stays pending for review.
 */
export async function submitAndApproveCount(
	db: D1Database,
	input: unknown,
	actor: Actor | null
): Promise<SaveResult<{ id: number }>> {
	requireRole(actor, POLICIES.inventoryReview);
	const parsed = z.object({ note: noteSchema }).safeParse(input);
	if (!parsed.success) {
		return invalid(parsed.error);
	}
	const sent = await submitCount(db, input, actor);
	if (!sent.ok) {
		return sent;
	}
	const row = await findPending(db, sent.id);
	return 'ok' in row ? row : approve(db, { row, note: parsed.data.note, edits: [] }, actor);
}

type ReversibleRow = CountRow & { approval: number | null };

// The count with its APPROVED event's id: the events log orders approvals and incidents exactly,
// where `reviewed_at` and `created_at` tie within a second.
function findReversible(db: D1Database, id: number): Promise<ReversibleRow | null> {
	return db
		.prepare(
			"select inventory_counts.*, (select max(id) from events where entity_type = 'INVENTORY_COUNT' and entity_id = inventory_counts.id and action = 'APPROVED') as approval from inventory_counts where id = ?"
		)
		.bind(id)
		.first<ReversibleRow>();
}

/**
 * The only rule for reversing a count's approval: why not, or null when it can. Only an approved
 * count, and only while its approval is still the last inventory movement of every product it
 * applied: no incident with that product `LOST` or `UNRECOVERABLE` reported or reversed after it,
 * no other count applying it approved after it, reversed since or not. Ordered by approval.
 */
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

// The reversal's own columns, apart from the review's so the count keeps who approved it, and each
// applied item's product back to its `system_qty`.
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

/**
 * Reverses an approved count, `ADMIN` and `MANAGER` only, with a required reason kept in the
 * event, while `reversalBlock` allows it: each applied item's product back to its `system_qty`,
 * the skipped ones untouched. The count, its adjustments and their events go in one batch.
 */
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

/** A row of «Revisar conteo». The stale items and overlapping counts only for a pending one. */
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

// The pending counts' stale items, against the products now, and each one's other pending counts
// sharing a product.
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

/** «Revisar conteo», `ADMIN` and `MANAGER` only: the pending counts first, then the reviewed ones, each newest first. */
export async function listCounts(db: D1Database, actor: Actor | null): Promise<CountSummary[]> {
	requireRole(actor, POLICIES.inventoryReview);
	const { results } = await db
		.prepare("select * from inventory_counts order by status = 'PENDING_APPROVAL' desc, id desc")
		.all<CountRow>();
	const counts = results.map((row) => ({ row, items: parseItems(row) }));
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
	/** A pending count: what approving it now would apply, skip and overlap. */
	preview: ApprovalPreview | null;
	/** An approved count: why it can't be reversed, or null when it can. */
	reversalBlock: string | null;
};

/** One count, `ADMIN` and `MANAGER` only, or null when there's none. */
export async function getCount(
	db: D1Database,
	input: unknown,
	actor: Actor | null
): Promise<CountDetail | null> {
	requireRole(actor, POLICIES.inventoryReview);
	const parsed = countIdSchema.safeParse(input);
	const row = parsed.success ? await findReversible(db, parsed.data) : null;
	if (null === row) {
		return null;
	}
	const items = parseItems(row);
	const isPending = 'PENDING_APPROVAL' === row.status;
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
		preview: isPending ? toPreview(await planApproval(db, items, row.id)) : null,
		reversalBlock: 'APPROVED' === row.status ? await reversalBlock(db, row) : null
	};
}

/** A product to count: a recoverable incident no count has verified yet. */
export type SuggestedProduct = {
	product_id: number;
	name: string;
	total_quantity: number;
	/** The recoverable units across those incidents. */
	recoverable: number;
	/** Their orders, ascending. */
	order_ids: number[];
};

// Each product's latest approval that applied it, not reversed, and the recoverable units reported
// after it.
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

/**
 * The only rule for the suggested list: each product with an `ACTIVE` incident holding a
 * `RECOVERABLE` item for it, reported after the last approved, not-reversed count that applied
 * that product (or any time, if none did), inactive products included. Per product: a count that
 * skipped it as stale verified nothing. Ordered by the `events` ids, like `reversalBlock`.
 */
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

/**
 * «En alquiler», by product id: the lines of the orders out at events (`OUT_FOR_DELIVERY` through
 * `OUT_FOR_PICKUP`; a `PICKED` one is still on the shelf). An extension adds its lines only once
 * its original has left `DELIVERED` and `OUT_FOR_PICKUP`: until then the original's count them.
 * An other product, sold rather than rented, is never on rent.
 */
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

/** A product «Buscar otro producto» offers: an active one, each variant its own. */
export type CountableProduct = { product_id: number; name: string; total_quantity: number };

/** The active catalog by name, for the count screen's search: everyone who counts. */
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

// Availability: what the orders holding stock leave of each product. It only informs: nothing
// reserves or blocks on it. The callers guard it with their own keys.

// The orders whose products are out of the warehouse, or promised: a cancelled or completed order
// no longer holds them, so cancelling releases them on its own.
const RESERVING_STATUSES = [
	'CONFIRMED',
	'PICKED',
	'OUT_FOR_DELIVERY',
	'DELIVERED',
	'OUT_FOR_PICKUP'
] as const;

/**
 * The reserving rule, availability's and Subalquiler's alike: each line of each order holding stock
 * (`RESERVING_STATUSES`) on each day from `?1` to `?2`, as `held(order_id, product_id, day, qty)`. An
 * order holds its lines from its delivery day to its pickup day, both included. `?3` is an order
 * left out, the one being edited, or null. A query appends its own `select` after it.
 */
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

// Each day subtracts what's held that day; a line's availability is its range's lowest day.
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

/** What's left of a product on the range's tightest day. Negative when it's overbooked: never clamped. */
export type Availability = { productId: number; available: number };

/** The days counted, both included; the order being edited, left out; the products, or null for all. */
export type AvailabilityRange = {
	delivery_date: string;
	pickup_date: string;
	order_id: number | null;
	product_ids: number[] | null;
};

/** Each product's availability for the range: a live query, never a reservation or a lock. */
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
