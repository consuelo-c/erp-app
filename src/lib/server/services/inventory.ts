import { z } from 'zod';
import { POLICIES } from '#lib/roles.ts';
import { hasAnyRole, requireRole, type Actor } from '../actor';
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
	category: z.enum(CATEGORIES).optional().catch(undefined)
});

export type CountSheetFilters = z.output<typeof sheetFiltersSchema>;

export type CountSheetRow = {
	id: number;
	name: string;
	category: Category;
	variantGroup: string | null;
	variantName: string | null;
	approved: { quantity: number; counter: string; note: string | null; sentAt: number } | null;
	pending: { quantity: number; counter: string; isOwn: boolean } | null;
	isRejected: boolean;
	tap: CountTap;
};

export type CountSheet = { products: CountSheetRow[]; filters: CountSheetFilters };

type SheetProductRow = {
	id: number;
	name: string;
	category: Category;
	variant_group: string | null;
	variant_name: string | null;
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
	'select id, name, category, variant_group, variant_name from products where active = 1';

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
		approved: approvedOf(counts.find((row) => 'APPROVED' === row.status)),
		pending,
		isRejected: 'REJECTED' === latest?.status,
		tap: tapOf(pending, reader.isReviewer)
	};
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
		.filter(({ category }) => undefined === filters.category || category === filters.category)
		.filter((product) =>
			matchesSearch(
				{
					name: product.name,
					variantGroup: product.variant_group,
					variantName: product.variant_name
				},
				filters.search
			)
		)
		.map((product) => sheetRow(product, byProduct.get(product.id) ?? [], { actor, isReviewer }));
	return { products: rows, filters };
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
