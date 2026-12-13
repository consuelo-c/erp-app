import { auditedUpdate } from '../audit';
import type { Actor } from '../actor';

export const STOCK_FIXED = 'Cantidad fijada por conteo';
export const STOCK_UNFIXED = 'Cantidad restaurada por reversión de conteo';

export function openingStock(quantity: number) {
	return { unlogged: { total_quantity: quantity }, logged: { total_quantity: quantity } };
}

async function readQuantity(db: D1Database, productId: number): Promise<number | null> {
	const row = await db
		.prepare('select total_quantity from products where id = ?')
		.bind(productId)
		.first<{ total_quantity: number }>();
	return row?.total_quantity ?? null;
}

export async function adjustStock(
	db: D1Database,
	actor: Actor,
	{ productId, delta }: { productId: number; delta: number }
): Promise<D1PreparedStatement[]> {
	const current = await readQuantity(db, productId);
	if (null === current || 0 === delta) {
		return [];
	}
	return auditedUpdate(db, {
		table: 'products',
		entityType: 'PRODUCT',
		action: 'INVENTORY_ADJUSTED',
		actor,
		id: productId,
		current: {},
		changes: {},
		computed: { total_quantity: { sql: 'total_quantity + ?', params: [delta] } },
		logged: {
			before: { total_quantity: current },
			after: { total_quantity: current + delta }
		}
	});
}

export async function setStock(
	db: D1Database,
	actor: Actor,
	{
		productId,
		quantity,
		reason
	}: { productId: number; quantity: number; reason: typeof STOCK_FIXED | typeof STOCK_UNFIXED }
): Promise<D1PreparedStatement[]> {
	const current = await readQuantity(db, productId);
	if (null === current) {
		return [];
	}
	return auditedUpdate(db, {
		table: 'products',
		entityType: 'PRODUCT',
		action: 'INVENTORY_ADJUSTED',
		actor,
		id: productId,
		current: { total_quantity: current },
		changes: { total_quantity: quantity },
		reason
	});
}

export type StockQuestion = { id: number; productIds: number[]; eventId: number };
type Kind = 'ANY' | 'FIXED';

async function firstMoved(
	db: D1Database,
	questions: StockQuestion[],
	kind: Kind
): Promise<Map<number, number>> {
	const asked = questions.filter((question) => 0 < question.productIds.length);
	if (0 === asked.length) {
		return new Map();
	}
	const counted =
		'ANY' === kind
			? 'count(*)'
			: `sum(case events.reason when '${STOCK_FIXED}' then 1 when '${STOCK_UNFIXED}' then -1 else 0 end)`;
	const { results } = await db
		.prepare(
			`select question.id, (select product.value from json_each(question.product_ids) as product
				where (select ${counted} from events where events.entity_type = 'PRODUCT' and events.action = 'INVENTORY_ADJUSTED'
					and events.entity_id = product.value and events.id > question.event_id) > 0
				limit 1) as product_id
			from (select json_extract(value, '$.id') as id, json_extract(value, '$.productIds') as product_ids,
				json_extract(value, '$.eventId') as event_id from json_each(?1)) as question`
		)
		.bind(JSON.stringify(asked))
		.all<{ id: number; product_id: number | null }>();
	return new Map(
		results.flatMap((row) => (null === row.product_id ? [] : [[row.id, row.product_id]]))
	);
}

export function hasStockMovedSince(
	db: D1Database,
	questions: StockQuestion[]
): Promise<Map<number, number>> {
	return firstMoved(db, questions, 'ANY');
}

export function hasStockBeenFixedSince(
	db: D1Database,
	questions: StockQuestion[]
): Promise<Map<number, number>> {
	return firstMoved(db, questions, 'FIXED');
}
