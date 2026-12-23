import type { DatabaseSync } from 'node:sqlite';
import { beforeEach, expect, test } from 'vitest';
import { actorWith, ADMIN, createFixture, DRIVER, MANAGER, SALES, WAREHOUSE } from '../db/fixture';
import { countDetailsSchema, getUnitsOnRent, listCountSheet, queryAvailability } from './inventory';
import { createExtension, type OrderStatus } from './orders';
import { adjustStock } from './stock';

let db: D1Database;
let database: DatabaseSync;
let fixture: ReturnType<typeof createFixture>;
let LUZ_MARINA: number;
let CHAIR: number;
let TABLECLOTH: number;

beforeEach(async () => {
	fixture = createFixture();
	({ db, database } = fixture);
	CHAIR = await fixture.product({
		name: 'Silla Tiffany dorada',
		rental_price: '1.000',
		total_quantity: '800'
	});
	TABLECLOTH = await fixture.product({
		name: 'Mantel blanco 3×3',
		rental_price: '1.000',
		total_quantity: '120',
		active: 'off'
	});
	LUZ_MARINA = await fixture.contact({ full_name: 'Luz Marina Restrepo' });
});

function stock(id: number): number {
	const row = database.prepare('select total_quantity from products where id = ?').get(id);
	return Number(row?.total_quantity);
}

async function sheet(input: unknown = {}, actor = WAREHOUSE) {
	return listCountSheet(db, input, actor);
}

async function rowOf(product: number, actor = WAREHOUSE) {
	const { products } = await sheet({}, actor);
	return products.find((row) => row.id === product);
}

test('a product never counted shows no counts and is open to count', async () => {
	expect(await rowOf(CHAIR)).toMatchObject({
		name: 'Silla Tiffany dorada',
		category: 'CHAIRS_TABLES',
		approved: null,
		pending: null,
		isRejected: false,
		tap: 'count'
	});
});

test('the sheet lists the active products only', async () => {
	const { products } = await sheet();
	expect(products.map((row) => row.id)).toEqual([CHAIR]);
	expect(await rowOf(TABLECLOTH)).toBeUndefined();
});

test('the approved row shows the latest approved count, its counter, note and sent date', async () => {
	await fixture.count(CHAIR, { quantity: 790, actor: SALES });
	await fixture.count(CHAIR, { quantity: 795, note: '  Dos con el asiento flojo ' });
	const row = await rowOf(CHAIR, DRIVER);
	expect(row?.approved).toEqual({
		quantity: 795,
		counter: 'warehouse',
		note: 'Dos con el asiento flojo',
		sentAt: expect.any(Number)
	});
	expect(row).toMatchObject({ pending: null, isRejected: false, tap: 'count' });
});

test('a pending count shows beside the approved one without replacing it', async () => {
	await fixture.count(CHAIR, { quantity: 790 });
	await fixture.count(CHAIR, { quantity: 118, status: 'PENDING', actor: DRIVER });
	const row = await rowOf(CHAIR, WAREHOUSE);
	expect(row?.approved).toMatchObject({ quantity: 790 });
	expect(row?.pending).toEqual({ quantity: 118, counter: 'driver', isOwn: false });
	expect(row?.isRejected).toBe(false);
});

test('a rejected latest count tags the row, and counting again clears the tag', async () => {
	await fixture.count(CHAIR, {
		quantity: 700,
		status: 'REJECTED',
		rejection_note: 'Faltó bodega 2'
	});
	expect(await rowOf(CHAIR)).toMatchObject({ approved: null, isRejected: true, tap: 'count' });
	await fixture.count(CHAIR, { quantity: 790, status: 'PENDING' });
	expect(await rowOf(CHAIR)).toMatchObject({ isRejected: false });
});

test('an older rejection under a newer approval is not a tag', async () => {
	await fixture.count(CHAIR, { quantity: 700, status: 'REJECTED' });
	await fixture.count(CHAIR, { quantity: 790 });
	expect(await rowOf(CHAIR)).toMatchObject({ isRejected: false });
});

test('tap: a non-reviewer edits their own pending count and leaves someone else’s alone', async () => {
	await fixture.count(CHAIR, { quantity: 790, status: 'PENDING', actor: WAREHOUSE });
	expect((await rowOf(CHAIR, WAREHOUSE))?.tap).toBe('edit');
	expect((await rowOf(CHAIR, WAREHOUSE))?.pending?.isOwn).toBe(true);
	for (const actor of [DRIVER, SALES]) {
		expect((await rowOf(CHAIR, actor))?.tap).toBe('none');
	}
});

test('tap: a reviewer reviews any pending count, their own included', async () => {
	await fixture.count(CHAIR, { quantity: 790, status: 'PENDING', actor: WAREHOUSE });
	for (const actor of [MANAGER, ADMIN]) {
		expect((await rowOf(CHAIR, actor))?.tap).toBe('review');
	}
	const linen = await fixture.product({ name: 'Mantel blanco', category: 'LINENS' });
	await fixture.count(linen, { quantity: 780, status: 'PENDING', actor: MANAGER });
	expect((await rowOf(linen, MANAGER))?.pending?.isOwn).toBe(true);
	expect((await rowOf(linen, MANAGER))?.tap).toBe('review');
});

test('search finds a product by name or variant, ignoring case and accents', async () => {
	const group = await fixture.product({
		name: 'Mantel redondo',
		new_variant_group: 'Mantel redondo',
		variant_name: 'Blanco lino',
		total_quantity: '10'
	});
	expect((await sheet({ search: 'SILLA' })).products.map((row) => row.id)).toEqual([CHAIR]);
	expect((await sheet({ search: 'lino' })).products.map((row) => row.id)).toEqual([group]);
	expect((await sheet({ search: 'zzz' })).products).toEqual([]);
});

test('the category filter narrows the sheet, and the filters come back as read', async () => {
	const linen = await fixture.product({ name: 'Mantel blanco', category: 'LINENS' });
	const result = await sheet({ search: ' mantel ', category: 'LINENS' });
	expect(result.products.map((row) => row.id)).toEqual([linen]);
	expect(result.filters).toEqual({ search: 'mantel', category: 'LINENS' });
	expect((await sheet({ category: 'DECOR' })).products).toEqual([]);
	expect((await sheet({ category: 'NOPE' })).filters).toEqual({ search: '', category: undefined });
});

test('every role reads the sheet, and no login gets a 403', async () => {
	for (const actor of [ADMIN, MANAGER, SALES, WAREHOUSE, DRIVER, actorWith('SALES', 'DRIVER')]) {
		expect((await sheet({}, actor)).products).toHaveLength(1);
	}
});

test('a count’s details are checked by one schema', () => {
	const snapshot = { stock: 800, on_rent: 0, lost: 0, unrecoverable: 0, recoverable: 0 };
	const valid = { quantity: 5, counter_name: 'Marlon', snapshot };
	expect(countDetailsSchema.safeParse(valid).success).toBe(true);
	expect(JSON.stringify(countDetailsSchema.parse({ ...valid, note: '  ' }))).not.toContain('note');
	for (const bad of [{ quantity: -1 }, { quantity: 1.5 }, { extra: 1 }, { counter_name: '' }]) {
		expect(countDetailsSchema.safeParse({ ...valid, ...bad }).success).toBe(false);
	}
});

const address = { address_1: 'Calle 10 # 43-12, El Poblado', address_2: null };

function chairsOrder(qty: number) {
	return {
		client_id: LUZ_MARINA,
		client_name: 'Luz Marina Restrepo',
		event_date: '2026-08-15',
		delivery_date: '2026-08-14',
		pickup_date: '2026-08-16',
		rental_days: 2,
		delivery_attributes: { method: 'COMPANY_DELIVERY', time: '14:00', ...address },
		pickup_attributes: { method: 'COMPANY_PICKUP', time: '08:00', ...address },
		order_items: [{ product_id: CHAIR, qty, unit_price: 2500 }],
		transport_cost: 0,
		deposit_amount: 0
	};
}

function rentChairs(qty = 120, status: OrderStatus = 'DELIVERED'): Promise<number> {
	return fixture.order({ ...chairsOrder(qty), status });
}

test('«En alquiler» adds the orders out at events; an extension only once its original is back', async () => {
	await rentChairs(100, 'OUT_FOR_DELIVERY');
	const original = await rentChairs(200, 'DELIVERED');
	await rentChairs(300, 'OUT_FOR_PICKUP');
	for (const status of ['PICKED', 'CONFIRMED', 'COMPLETED'] as const) {
		await rentChairs(1000, status);
	}
	const extension = { ...chairsOrder(50), pickup_date: '2026-08-18', parent_order_id: original };
	expect(await createExtension(db, extension, SALES)).toMatchObject({ ok: true });
	expect(await getUnitsOnRent(db, WAREHOUSE)).toEqual({ [CHAIR]: 600 });
	await fixture.advanceTo(original, 'COMPLETED');
	expect(await getUnitsOnRent(db, DRIVER)).toEqual({ [CHAIR]: 450 });
});

test('availability: what reserving orders leave of each product on the range, the edited order left out', async () => {
	const held = await rentChairs(120, 'CONFIRMED');
	await rentChairs(300, 'CANCELLED');
	const range = { delivery_date: '2026-08-16', pickup_date: '2026-08-20', order_id: null };
	expect(await queryAvailability(db, { ...range, product_ids: null })).toEqual([
		{ productId: CHAIR, available: 680 },
		{ productId: TABLECLOTH, available: 120 }
	]);
	expect(await queryAvailability(db, { ...range, product_ids: [CHAIR] })).toEqual([
		{ productId: CHAIR, available: 680 }
	]);
	expect(await queryAvailability(db, { ...range, order_id: held, product_ids: [CHAIR] })).toEqual([
		{ productId: CHAIR, available: 800 }
	]);
	const after = { delivery_date: '2026-08-17', pickup_date: '2026-08-17', order_id: null };
	expect(await queryAvailability(db, { ...after, product_ids: [CHAIR] })).toEqual([
		{ productId: CHAIR, available: 800 }
	]);
});

test('two stock changes read before either is written both apply', async () => {
	const fromIncident = await adjustStock(db, DRIVER, { productId: CHAIR, delta: -4 });
	const fromCount = await adjustStock(db, MANAGER, { productId: CHAIR, delta: -3 });
	await db.batch([...fromIncident, ...fromCount]);
	expect(stock(CHAIR)).toBe(793);
});
