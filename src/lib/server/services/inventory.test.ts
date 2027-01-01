import type { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { actorWith, ADMIN, createFixture, DRIVER, MANAGER, SALES, WAREHOUSE } from '../db/fixture';
import {
	approveCount,
	countDetailsSchema,
	editCount,
	getCountSheetProduct,
	getUnitsOnRent,
	listCountSheet,
	queryAvailability,
	rejectCount,
	submitCount
} from './inventory';
import { saveIncident } from './incidents';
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

afterEach(() => {
	vi.useRealTimers();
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
	expect(result.filters).toEqual({ search: 'mantel', category: 'LINENS', page: 1 });
	expect((await sheet({ category: 'DECOR' })).products).toEqual([]);
	expect((await sheet({ category: 'NOPE' })).filters).toEqual({
		search: '',
		category: undefined,
		page: 1
	});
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

function productEvents(entityType: string, action: string) {
	return database
		.prepare(
			'select entity_id, actor_username, before, after from events where entity_type = ? and action = ? order by id'
		)
		.all(entityType, action)
		.map((event) => ({
			entityId: Number(event.entity_id),
			actor: String(event.actor_username),
			before: null === event.before ? null : JSON.parse(String(event.before)),
			after: JSON.parse(String(event.after))
		}));
}

function countRow(id: number) {
	const row = database
		.prepare('select status, details, created_by from product_counts where id = ?')
		.get(id);
	return {
		status: String(row?.status),
		created_by: String(row?.created_by),
		details: countDetailsSchema.parse(JSON.parse(String(row?.details)))
	};
}

async function popup(product = CHAIR, actor = WAREHOUSE) {
	return getCountSheetProduct(db, { productId: product }, actor);
}

async function reportOn(order: number, items: { qty: number; outcome: string }[]) {
	const input = {
		order_id: String(order),
		incident_description: 'Llegaron mojadas',
		items: items.map((item) => ({ product_id: CHAIR, ...item }))
	};
	const result = await saveIncident(db, input, WAREHOUSE);
	if (!result.ok) {
		throw new Error(result.message);
	}
	return result.id;
}

test('the popup read: stock, last count, units on rent and the pending count', async () => {
	await fixture.count(CHAIR, { quantity: 790, note: 'Dos flojas', actor: SALES });
	await rentChairs(120, 'DELIVERED');
	await fixture.count(CHAIR, { quantity: 118, status: 'PENDING', actor: DRIVER });
	const read = await popup(CHAIR, WAREHOUSE);
	expect(read).toMatchObject({
		id: CHAIR,
		name: 'Silla Tiffany dorada',
		stock: 790,
		onRent: 120,
		approved: { quantity: 790, counter: 'sales', note: 'Dos flojas', sentAt: expect.any(Number) },
		pending: {
			id: expect.any(Number),
			quantity: 118,
			counter: 'driver',
			isOwn: false,
			note: null,
			sentAt: expect.any(Number)
		},
		novedades: { lost: 0, unrecoverable: 0, recoverable: 0 }
	});
	expect(read?.pending?.snapshot).toMatchObject({ stock: 790 });
});

test('the popup read is null for a missing or inactive product', async () => {
	expect(await popup(TABLECLOTH)).toBeNull();
	expect(await popup(9999)).toBeNull();
});

test('the popup shows a product never counted with no approved, pending or history', async () => {
	expect(await popup()).toMatchObject({ approved: null, pending: null, history: [], onRent: 0 });
});

test('novedades count rows reported after the latest approved count, Sucio left out', async () => {
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime(new Date('2026-11-10T10:00:00-05:00'));
	const order = await rentChairs(100, 'DELIVERED');
	await reportOn(order, [{ qty: 4, outcome: 'LOST' }]);
	vi.setSystemTime(new Date('2026-11-10T11:00:00-05:00'));
	await fixture.count(CHAIR, { quantity: 700 });
	vi.setSystemTime(new Date('2026-11-10T12:00:00-05:00'));
	await reportOn(order, [
		{ qty: 4, outcome: 'LOST' },
		{ qty: 2, outcome: 'UNRECOVERABLE' },
		{ qty: 5, outcome: 'RECOVERABLE' },
		{ qty: 6, outcome: 'DIRTY' }
	]);
	const other = await rentChairs(100, 'DELIVERED');
	await reportOn(other, [{ qty: 3, outcome: 'LOST' }]);
	const reversed = await rentChairs(100, 'DELIVERED');
	await reportOn(reversed, [{ qty: 7, outcome: 'LOST' }]);
	await reportOn(reversed, []);
	expect((await popup())?.novedades).toEqual({ lost: 3, unrecoverable: 2, recoverable: 5 });
	vi.setSystemTime(new Date('2026-11-10T13:00:00-05:00'));
	await fixture.count(CHAIR, { quantity: 690 });
	expect((await popup())?.novedades).toEqual({ lost: 0, unrecoverable: 0, recoverable: 0 });
});

test('the history is the last 5 counts, newest first, with the rejection reason', async () => {
	for (const quantity of [1, 2, 3, 4]) {
		await fixture.count(CHAIR, { quantity });
	}
	await fixture.count(CHAIR, {
		quantity: 5,
		status: 'REJECTED',
		rejection_note: 'Faltó bodega 2',
		actor: SALES
	});
	await fixture.count(CHAIR, { quantity: 6, status: 'PENDING' });
	const { history } = (await popup())!;
	expect(history.map((count) => count.quantity)).toEqual([6, 5, 4, 3, 2]);
	expect(history[0]).toMatchObject({
		status: 'PENDING',
		counter: 'warehouse',
		rejectionNote: null
	});
	expect(history[1]).toMatchObject({
		status: 'REJECTED',
		counter: 'sales',
		rejectionNote: 'Faltó bodega 2'
	});
});

test('allows: count while nothing is pending, edit on one’s own pending, review for managers', async () => {
	expect((await popup())?.allows).toEqual({
		count: null,
		edit: expect.any(String),
		approve: 'Tu rol no permite hacerlo',
		reject: 'Tu rol no permite hacerlo'
	});
	await fixture.count(CHAIR, { quantity: 5, status: 'PENDING', actor: WAREHOUSE });
	expect((await popup(CHAIR, WAREHOUSE))?.allows).toMatchObject({
		count: expect.any(String),
		edit: null
	});
	expect((await popup(CHAIR, DRIVER))?.allows).toMatchObject({
		count: expect.any(String),
		edit: 'Solo quien contó puede editar este conteo'
	});
	expect((await popup(CHAIR, MANAGER))?.allows).toMatchObject({
		approve: null,
		reject: null,
		edit: expect.any(String)
	});
	const own = await fixture.product({ name: 'Mantel', category: 'LINENS' });
	await fixture.count(own, { quantity: 5, status: 'PENDING', actor: MANAGER });
	expect((await popup(own, MANAGER))?.allows).toMatchObject({
		edit: null,
		approve: null,
		reject: null
	});
});

test('the popup read is a 401 or 403 without access', async () => {
	await expect(getCountSheetProduct(db, { productId: CHAIR }, null)).rejects.toMatchObject({
		status: 401
	});
	await expect(
		getCountSheetProduct(db, { productId: CHAIR }, actorWith('GUEST' as never))
	).rejects.toMatchObject({ status: 403 });
});

test('units on rent can be read for one product', async () => {
	await rentChairs(100, 'DELIVERED');
	expect(await getUnitsOnRent(db, WAREHOUSE, CHAIR)).toEqual({ [CHAIR]: 100 });
	expect(await getUnitsOnRent(db, WAREHOUSE, 9999)).toEqual({});
});

test('sending stores the counter, the snapshot and a CREATED event', async () => {
	const order = await rentChairs(100, 'DELIVERED');
	await reportOn(order, [
		{ qty: 4, outcome: 'LOST' },
		{ qty: 2, outcome: 'RECOVERABLE' }
	]);
	const result = await submitCount(
		db,
		{ productId: String(CHAIR), quantity: ' 790 ', note: ' Dos flojas ' },
		SALES
	);
	if (!result.ok) {
		throw new Error(result.message);
	}
	expect(countRow(result.id)).toEqual({
		status: 'PENDING',
		created_by: 'sales',
		details: {
			quantity: 790,
			note: 'Dos flojas',
			counter_name: 'sales',
			snapshot: { stock: 796, on_rent: 100, lost: 4, unrecoverable: 0, recoverable: 2 }
		}
	});
	expect(productEvents('PRODUCT_COUNT', 'CREATED')).toHaveLength(1);
	expect((await popup())?.pending).toMatchObject({
		id: result.id,
		quantity: 790,
		note: 'Dos flojas'
	});
});

test('the counter’s name is their employee’s name when the login has one', async () => {
	const actor = await fixture.employee({ full_name: 'Marlon Giraldo', roles: ['WAREHOUSE'] });
	const result = await submitCount(db, { productId: CHAIR, quantity: 5 }, actor);
	expect(result.ok && countRow(result.id).details.counter_name).toBe('Marlon Giraldo');
});

test('sending refuses a bad quantity on the quantity field and a missing product', async () => {
	for (const quantity of ['', 'abc', -1, 1.5, '2.5', undefined]) {
		const result = await submitCount(db, { productId: CHAIR, quantity }, WAREHOUSE);
		expect(result).toMatchObject({ ok: false, errors: { quantity: expect.any(String) } });
	}
	expect(await submitCount(db, { productId: CHAIR, quantity: 0 }, WAREHOUSE)).toMatchObject({
		ok: true
	});
	for (const productId of [TABLECLOTH, 9999]) {
		expect(await submitCount(db, { productId, quantity: 3 }, WAREHOUSE)).toMatchObject({
			ok: false
		});
	}
});

test('sending refuses a product that already has a pending count, and allows one after a review', async () => {
	await fixture.count(CHAIR, { quantity: 5, status: 'PENDING', actor: DRIVER });
	const refused = await submitCount(db, { productId: CHAIR, quantity: 6 }, WAREHOUSE);
	expect(refused).toMatchObject({
		ok: false,
		message: 'Este producto ya tiene un conteo pendiente'
	});
	const pendingId = Number(database.prepare('select id from product_counts').get()?.id);
	await rejectCount(db, { id: pendingId }, MANAGER);
	const resent = await submitCount(db, { productId: CHAIR, quantity: 6 }, WAREHOUSE);
	expect(resent).toMatchObject({ ok: true });
	await approveCount(db, { id: resent.ok ? resent.id : 0 }, MANAGER);
	expect(await submitCount(db, { productId: CHAIR, quantity: 7 }, WAREHOUSE)).toMatchObject({
		ok: true
	});
});

test('a count that loses the race to the unique index gets the same refusal, not an error', async () => {
	await fixture.count(CHAIR, { quantity: 5, status: 'PENDING', actor: DRIVER });
	const blind = new Proxy(db, {
		get: (target, key) =>
			'prepare' === key
				? (sql: string) =>
						sql.includes('as found')
							? { bind: () => ({ first: async () => null }) }
							: target.prepare(sql)
				: Reflect.get(target, key).bind(target)
	});
	expect(await submitCount(blind, { productId: CHAIR, quantity: 6 }, WAREHOUSE)).toMatchObject({
		ok: false,
		message: 'Este producto ya tiene un conteo pendiente'
	});
});

test('sending is a 403 for a login without inventoryCount', async () => {
	await expect(
		submitCount(db, { productId: CHAIR, quantity: 5 }, actorWith('GUEST' as never))
	).rejects.toMatchObject({ status: 403 });
	await expect(
		editCount(db, { id: 1, quantity: 5 }, actorWith('GUEST' as never))
	).rejects.toMatchObject({ status: 403 });
});

test('editing changes one’s own pending count, retakes the snapshot and keeps the old values', async () => {
	const sent = await submitCount(
		db,
		{ productId: CHAIR, quantity: 790, note: 'Dos flojas' },
		WAREHOUSE
	);
	const id = sent.ok ? sent.id : 0;
	await rentChairs(50, 'DELIVERED');
	expect(await editCount(db, { id, quantity: '795', note: ' ' }, WAREHOUSE)).toEqual({ ok: true });
	const { details } = countRow(id);
	expect(details).toMatchObject({
		quantity: 795,
		counter_name: 'warehouse',
		snapshot: { on_rent: 50 }
	});
	expect(details.note).toBeUndefined();
	const [event] = productEvents('PRODUCT_COUNT', 'EDITED');
	expect(event.entityId).toBe(id);
	expect(event.before).toMatchObject({ 'details.quantity': 790, 'details.note': 'Dos flojas' });
	expect(event.after).toMatchObject({ 'details.quantity': 795, 'details.note': null });
});

test('editing refuses someone else’s count, a reviewed one and a bad quantity', async () => {
	const sent = await submitCount(db, { productId: CHAIR, quantity: 790 }, WAREHOUSE);
	const id = sent.ok ? sent.id : 0;
	expect(await editCount(db, { id, quantity: 5 }, MANAGER)).toMatchObject({
		ok: false,
		message: 'Solo quien contó puede editar este conteo'
	});
	expect(await editCount(db, { id, quantity: -2 }, WAREHOUSE)).toMatchObject({
		ok: false,
		errors: { quantity: expect.any(String) }
	});
	await approveCount(db, { id }, MANAGER);
	expect(await editCount(db, { id, quantity: 5 }, WAREHOUSE)).toMatchObject({ ok: false });
	expect(await editCount(db, { id: 9999, quantity: 5 }, WAREHOUSE)).toMatchObject({ ok: false });
	expect(countRow(id).details.quantity).toBe(790);
});

function staleRead(source: D1Database, id: number): D1Database {
	const stale = database.prepare('select * from product_counts where id = ?').get(id);
	return new Proxy(source, {
		get: (target, key) =>
			'prepare' === key
				? (sql: string) =>
						sql.includes('from product_counts where id = ?')
							? { bind: () => ({ first: async () => stale }) }
							: target.prepare(sql)
				: Reflect.get(target, key).bind(target)
	});
}

async function pendingCount(actor = WAREHOUSE, quantity = 790): Promise<number> {
	const sent = await submitCount(db, { productId: CHAIR, quantity, note: 'Dos flojas' }, actor);
	return sent.ok ? sent.id : 0;
}

test('approving sets the stock to the counted quantity, logged as «Cantidad fijada por conteo»', async () => {
	const id = await pendingCount();
	expect(await approveCount(db, { id }, MANAGER)).toEqual({ ok: true, id });
	expect(stock(CHAIR)).toBe(790);
	const row = countRow(id);
	expect(row.status).toBe('APPROVED');
	expect(row.details.reviewer_name).toBe('manager');
	const reviewed = database
		.prepare('select reviewed_by, reviewed_at from product_counts where id = ?')
		.get(id);
	expect(reviewed).toMatchObject({ reviewed_by: 'manager', reviewed_at: expect.any(Number) });
	const [adjusted] = database
		.prepare(
			"select reason, before, after from events where entity_type = 'PRODUCT' and entity_id = ? and action = 'INVENTORY_ADJUSTED' order by id desc"
		)
		.all(CHAIR);
	expect(adjusted).toMatchObject({ reason: 'Cantidad fijada por conteo' });
	expect(productEvents('PRODUCT_COUNT', 'APPROVED')).toHaveLength(1);
	expect((await rowOf(CHAIR))?.approved).toMatchObject({ quantity: 790 });
});

test('a reviewer may approve their own count, and a stock that moved after the count does not block it', async () => {
	const id = await pendingCount(MANAGER, 700);
	await adjustStock(db, MANAGER, { productId: CHAIR, delta: -50 }).then((statements) =>
		db.batch(statements)
	);
	expect(stock(CHAIR)).toBe(750);
	expect(await approveCount(db, { id }, MANAGER)).toMatchObject({ ok: true });
	expect(stock(CHAIR)).toBe(700);
});

test('rejecting stores the optional note, leaves the stock and shows in the popup’s last 5', async () => {
	const id = await pendingCount();
	expect(await rejectCount(db, { id, note: ' Faltó bodega 2 ' }, MANAGER)).toEqual({
		ok: true,
		id
	});
	expect(stock(CHAIR)).toBe(800);
	const row = countRow(id);
	expect(row.status).toBe('REJECTED');
	expect(row.details).toMatchObject({ reviewer_name: 'manager', rejection_note: 'Faltó bodega 2' });
	expect((await popup())?.history[0]).toMatchObject({
		status: 'REJECTED',
		rejectionNote: 'Faltó bodega 2'
	});
	expect(productEvents('PRODUCT_COUNT', 'REJECTED')).toHaveLength(1);
	const other = await pendingCount(SALES, 5);
	expect(await rejectCount(db, { id: other }, ADMIN)).toMatchObject({ ok: true });
	expect(countRow(other).details.rejection_note).toBeUndefined();
});

test('a count is reviewed once: a second approve or reject is refused', async () => {
	const id = await pendingCount();
	await approveCount(db, { id }, MANAGER);
	expect(await approveCount(db, { id }, ADMIN)).toMatchObject({
		ok: false,
		message: 'Este conteo ya fue revisado'
	});
	expect(await rejectCount(db, { id }, ADMIN)).toMatchObject({ ok: false });
	const second = await pendingCount(WAREHOUSE, 5);
	await rejectCount(db, { id: second }, MANAGER);
	expect(await approveCount(db, { id: second }, MANAGER)).toMatchObject({ ok: false });
	expect(await approveCount(db, { id: 9999 }, MANAGER)).toMatchObject({ ok: false });
	expect(stock(CHAIR)).toBe(790);
});

test('a review that loses the race writes nothing and gets the same refusal', async () => {
	const id = await pendingCount();
	const blind = staleRead(db, id);
	await approveCount(db, { id }, MANAGER);
	const eventsBefore = database.prepare('select count(*) as total from events').get();
	for (const result of [
		await approveCount(blind, { id }, ADMIN),
		await rejectCount(blind, { id }, ADMIN)
	]) {
		expect(result).toMatchObject({ ok: false, message: 'Este conteo ya fue revisado' });
	}
	expect(database.prepare('select count(*) as total from events').get()).toEqual(eventsBefore);
	expect(countRow(id).status).toBe('APPROVED');
	expect(stock(CHAIR)).toBe(790);
});

test('an edit that loses the race to a review writes nothing and gets the refusal', async () => {
	const id = await pendingCount();
	const blind = staleRead(db, id);
	await approveCount(db, { id }, MANAGER);
	expect(await editCount(blind, { id, quantity: 5 }, WAREHOUSE)).toMatchObject({
		ok: false,
		message: 'Este conteo ya fue revisado'
	});
	expect(countRow(id).details.quantity).toBe(790);
	expect(productEvents('PRODUCT_COUNT', 'EDITED')).toHaveLength(0);
});

test('editing with the same values is a successful no-op', async () => {
	const id = await pendingCount();
	const [{ total: before }] = database.prepare('select count(*) as total from events').all() as {
		total: number;
	}[];
	expect(await editCount(db, { id, quantity: 790, note: 'Dos flojas' }, WAREHOUSE)).toEqual({
		ok: true
	});
	const [{ total }] = database.prepare('select count(*) as total from events').all() as {
		total: number;
	}[];
	expect(total).toBe(before);
});

test('editing a count whose product was deactivated is refused', async () => {
	const id = await pendingCount();
	await fixture.editProduct(CHAIR, { active: 'off' });
	expect(await editCount(db, { id, quantity: 5 }, WAREHOUSE)).toMatchObject({ ok: false });
	expect(countRow(id).details.quantity).toBe(790);
});

test('reviewing is a 403 without inventoryReview', async () => {
	const id = await pendingCount();
	for (const actor of [WAREHOUSE, SALES, DRIVER]) {
		await expect(approveCount(db, { id }, actor)).rejects.toMatchObject({ status: 403 });
		await expect(rejectCount(db, { id }, actor)).rejects.toMatchObject({ status: 403 });
	}
	expect(countRow(id).status).toBe('PENDING');
});
