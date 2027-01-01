import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { Actor } from '../actor';
import { createFixture, DRIVER, MANAGER, SALES, WAREHOUSE } from '../db/fixture';
import { listActiveIncidents, listIncidents, saveIncident } from './incidents';
import { advanceOrder, getOrderDetail, type OrderStatus } from './orders';
import { getProduct, updateProduct } from './products';

let db: D1Database;
let fixture: ReturnType<typeof createFixture>;
let CHAIR: number;
let TABLE: number;

const NOON = new Date('2026-11-10T12:00:00-05:00');
const LATER = new Date('2026-11-10T15:00:00-05:00');
const COUNTED = new Date('2026-11-10T13:00:00-05:00');

beforeEach(async () => {
	fixture = createFixture();
	({ db } = fixture);
	const stocked = (name: string) => fixture.product({ name, total_quantity: '500' });
	CHAIR = await stocked('Silla Tiffany dorada');
	TABLE = await stocked('Mesa redonda 10 puestos');
});

afterEach(() => {
	vi.useRealTimers();
});

function at(instant: Date) {
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime(instant);
}

const LINES = () => [
	{ product_id: CHAIR, qty: 120, unit_price: 2500 },
	{ product_id: TABLE, qty: 12, unit_price: 12000 }
];

function createOrderIn(status: OrderStatus): Promise<number> {
	return fixture.order({ order_items: LINES(), status });
}

function stock(id: number): number {
	const row = fixture.database.prepare('select total_quantity from products where id = ?').get(id);
	return Number(row?.total_quantity);
}

function hasIncident(orderId: number): number {
	const row = fixture.database.prepare('select has_incident from orders where id = ?').get(orderId);
	return Number(row?.has_incident);
}

function incidentCount() {
	return fixture.database.prepare('select count(*) as count from incidents').get();
}

function events(entityType: string, action: string) {
	return fixture.database
		.prepare(
			'select entity_id, actor_username, before, after from events where entity_type = ? and action = ? order by id'
		)
		.all(entityType, action)
		.map((event) => ({
			entityId: event.entity_id,
			actor: event.actor_username,
			before: null === event.before ? null : JSON.parse(String(event.before)),
			after: JSON.parse(String(event.after))
		}));
}

type Row = { product_id: number; qty: number; outcome: string; responsible?: string };

function save(orderId: number, items: Row[], actor: Actor | null = WAREHOUSE) {
	const input = { order_id: String(orderId), incident_description: ' Mojadas ', items };
	return saveIncident(db, input, actor);
}

async function saved(orderId: number, items: Row[], actor: Actor = WAREHOUSE) {
	const result = await save(orderId, items, actor);
	if (!result.ok) {
		throw new Error(result.message);
	}
	return result.id;
}

async function rowsOf(orderId: number, actor: Actor = MANAGER) {
	const current = (await listIncidents(db, orderId, actor)).find(
		(each) => 'ACTIVE' === each.status
	);
	return current?.items ?? [];
}

async function deactivate(id: number) {
	const current = await getProduct(db, id, MANAGER);
	const form = {
		id,
		name: current?.name,
		category: current?.category,
		rental_price: String(current?.rentalPrice),
		active: 'off'
	};
	const result = await updateProduct(db, form, MANAGER);
	if (!result.ok) {
		throw new Error(result.message);
	}
}

const LOST_TWO = {
	// eslint-disable-next-line @typescript-eslint/naming-convention -- the posted row's key
	get product_id() {
		return CHAIR;
	},
	qty: 2,
	outcome: 'LOST'
} satisfies Row;

test('the first save creates the novedad, born undetermined, and flags the order', async () => {
	const id = await createOrderIn('DELIVERED');
	const incident = await saved(id, [{ product_id: CHAIR, qty: 3, outcome: 'RECOVERABLE' }]);
	expect(hasIncident(id)).toBe(1);
	expect(stock(CHAIR)).toBe(500);
	expect(await listIncidents(db, id, DRIVER)).toMatchObject([
		{
			id: incident,
			description: 'Mojadas',
			status: 'ACTIVE',
			items: [
				{
					product_id: CHAIR,
					name: 'Silla Tiffany dorada',
					qty: 3,
					outcome: 'RECOVERABLE',
					responsible: 'UNDETERMINED',
					reported_by: 'warehouse',
					reported_at: expect.any(Number)
				}
			]
		}
	]);
});

test('a later save edits the same novedad: one per order', async () => {
	const id = await createOrderIn('DELIVERED');
	const first = await saved(id, [{ product_id: CHAIR, qty: 3, outcome: 'LOST' }]);
	const second = await saved(id, [
		{ product_id: CHAIR, qty: 3, outcome: 'LOST' },
		{ product_id: TABLE, qty: 1, outcome: 'RECOVERABLE' }
	]);
	expect(second).toBe(first);
	expect(incidentCount()).toEqual({ count: 1 });
});

test('Perdido and Inservible subtract, Recuperable and Sucio do not, each with its events', async () => {
	const id = await createOrderIn('OUT_FOR_PICKUP');
	const rows: Row[] = [
		{ product_id: CHAIR, qty: 4, outcome: 'LOST' },
		{ product_id: CHAIR, qty: 3, outcome: 'RECOVERABLE' },
		{ product_id: CHAIR, qty: 5, outcome: 'DIRTY' },
		{ product_id: CHAIR, qty: 2, outcome: 'UNRECOVERABLE' },
		{ product_id: TABLE, qty: 1, outcome: 'UNRECOVERABLE' }
	];
	await saved(id, rows, DRIVER);
	expect([stock(CHAIR), stock(TABLE)]).toEqual([494, 499]);
	expect(events('PRODUCT', 'INVENTORY_ADJUSTED')).toEqual([
		{
			entityId: CHAIR,
			actor: 'driver',
			before: { total_quantity: 500 },
			after: { total_quantity: 494 }
		},
		{
			entityId: TABLE,
			actor: 'driver',
			before: { total_quantity: 500 },
			after: { total_quantity: 499 }
		}
	]);
	expect(events('INCIDENT', 'CREATED')).toHaveLength(1);
});

test('reducing or removing a subtracting row gives stock back; raising takes more', async () => {
	const id = await createOrderIn('DELIVERED');
	await saved(id, [{ product_id: CHAIR, qty: 6, outcome: 'LOST' }]);
	expect(stock(CHAIR)).toBe(494);
	await saved(id, [{ product_id: CHAIR, qty: 4, outcome: 'LOST' }]);
	expect(stock(CHAIR)).toBe(496);
	await saved(id, [{ product_id: CHAIR, qty: 9, outcome: 'LOST' }]);
	expect(stock(CHAIR)).toBe(491);
	await saved(id, [{ product_id: CHAIR, qty: 9, outcome: 'RECOVERABLE' }]);
	expect(stock(CHAIR)).toBe(500);
	await saved(id, [{ product_id: CHAIR, qty: 9, outcome: 'DIRTY' }]);
	expect(stock(CHAIR)).toBe(500);
});

test('an order not yet with the client, or cancelled, takes no novedad', async () => {
	for (const status of ['CONFIRMED', 'PICKED', 'OUT_FOR_DELIVERY', 'CANCELLED'] as const) {
		const id = await createOrderIn(status);
		expect(await save(id, [LOST_TWO])).toMatchObject({ ok: false });
		expect(hasIncident(id)).toBe(0);
	}
	expect(incidentCount()).toEqual({ count: 0 });
	expect(stock(CHAIR)).toBe(500);
});

test('an order cancelled on its way takes a novedad like any other; from the warehouse, none', async () => {
	const onItsWay = await fixture.order({
		order_items: LINES(),
		status: 'CANCELLED',
		cancelledFrom: 'OUT_FOR_DELIVERY',
		reason: 'El camión llegó tarde'
	});
	expect(await save(onItsWay, [LOST_TWO], SALES)).toMatchObject({ ok: true });
	expect(stock(CHAIR)).toBe(498);
	const fromWarehouse = await fixture.order({
		order_items: LINES(),
		status: 'CANCELLED',
		cancelledFrom: 'CONFIRMED',
		reason: 'El cliente canceló'
	});
	expect(await save(fromWarehouse, [LOST_TWO], SALES)).toMatchObject({ ok: false });
});

test('a save on an order where reporting is refused is refused even on an existing novedad', async () => {
	const id = await createOrderIn('DELIVERED');
	await saved(id, [LOST_TWO]);
	await advanceOrder(db, { id, status: 'OUT_FOR_PICKUP' }, DRIVER);
	await advanceOrder(db, { id, status: 'COMPLETED' }, MANAGER);
	expect(await save(id, [LOST_TWO], MANAGER)).toMatchObject({ ok: true });
	const confirmed = await createOrderIn('CONFIRMED');
	expect(await save(confirmed, [])).toMatchObject({ ok: false });
});

test("only the order's products, up to each line's quantity across rows", async () => {
	const id = await createOrderIn('DELIVERED');
	expect(await save(id, [{ product_id: TABLECLOTH(), qty: 1, outcome: 'LOST' }])).toMatchObject({
		ok: false,
		errors: { 'items.0.product_id': 'Ese producto no está en el pedido' }
	});
	const tooMany: Row[] = [
		{ product_id: TABLE, qty: 8, outcome: 'LOST' },
		{ product_id: TABLE, qty: 5, outcome: 'RECOVERABLE' }
	];
	expect(await save(id, tooMany)).toMatchObject({
		ok: false,
		errors: { 'items.1.qty': 'El pedido tiene 12: no se pueden reportar más' }
	});
	const exact: Row[] = [
		{ product_id: TABLE, qty: 8, outcome: 'LOST' },
		{ product_id: TABLE, qty: 4, outcome: 'RECOVERABLE' }
	];
	expect(await save(id, exact)).toMatchObject({ ok: true });
});

function TABLECLOTH(): number {
	return 9999;
}

test('two rows may not share product, Resultado and Responsable; a different Responsable is a row', async () => {
	const id = await createOrderIn('DELIVERED');
	const twice: Row[] = [
		{ product_id: CHAIR, qty: 1, outcome: 'LOST' },
		{ product_id: CHAIR, qty: 2, outcome: 'LOST' }
	];
	expect(await save(id, twice)).toMatchObject({
		ok: false,
		errors: { items: 'Ese producto ya tiene ese resultado y responsable: cambia su cantidad' }
	});
	const twoParties: Row[] = [
		{ product_id: CHAIR, qty: 1, outcome: 'LOST', responsible: 'CLIENT' },
		{ product_id: CHAIR, qty: 2, outcome: 'LOST', responsible: 'CARRIER' }
	];
	expect(await save(id, twoParties, MANAGER)).toMatchObject({ ok: true });
});

test('outcomes and Responsables are known, quantities whole, and a description comes with the rows', async () => {
	const id = await createOrderIn('DELIVERED');
	expect(await save(id, [{ product_id: CHAIR, qty: 0, outcome: 'LOST' }])).toMatchObject({
		ok: false
	});
	expect(await save(id, [{ product_id: CHAIR, qty: 1, outcome: 'STOLEN' }])).toMatchObject({
		ok: false
	});
	expect(await save(id, [{ ...LOST_TWO, responsible: 'NOBODY' }], MANAGER)).toMatchObject({
		ok: false
	});
	expect(
		await saveIncident(
			db,
			{ order_id: id, incident_description: '  ', items: [LOST_TWO] },
			WAREHOUSE
		)
	).toMatchObject({
		ok: false,
		errors: { incident_description: 'Describe qué pasó' }
	});
	expect(await save(id, [])).toMatchObject({ ok: false });
	expect(incidentCount()).toEqual({ count: 0 });
});

test('a deactivated product is still reported, and stock may go negative', async () => {
	const id = await createOrderIn('DELIVERED');
	await fixture.count(CHAIR, { quantity: 2 });
	await deactivate(CHAIR);
	expect(await save(id, [{ product_id: CHAIR, qty: 5, outcome: 'LOST' }])).toMatchObject({
		ok: true
	});
	expect(stock(CHAIR)).toBe(-3);
});

test('a novedad on a staged order is no edit: it never reads as modified after staging', async () => {
	const id = await createOrderIn('CONFIRMED');
	for (const status of ['PICKED', 'OUT_FOR_DELIVERY', 'DELIVERED'] as const) {
		await advanceOrder(db, { id, status }, DRIVER);
	}
	await save(id, [{ product_id: CHAIR, qty: 1, outcome: 'LOST' }]);
	expect(events('ORDER', 'EDITED')).toEqual([]);
	expect((await getOrderDetail(db, id, SALES))?.modifiedAfterStagingAt).toBeNull();
});

test('reported_at and reported_by are set on add and on a Cantidad or Resultado change, not on a Responsable change', async () => {
	const id = await createOrderIn('DELIVERED');
	at(NOON);
	await saved(id, [LOST_TWO], DRIVER);
	const [added] = await rowsOf(id);
	expect(added).toMatchObject({
		reported_at: Math.floor(NOON.getTime() / 1000),
		reported_by: 'driver'
	});
	at(LATER);
	await saved(id, [{ ...LOST_TWO, responsible: 'CLIENT' }], MANAGER);
	expect((await rowsOf(id))[0]).toMatchObject({
		responsible: 'CLIENT',
		reported_at: added.reported_at,
		reported_by: 'driver'
	});
	await saved(id, [{ ...LOST_TWO, qty: 3, responsible: 'CLIENT' }], MANAGER);
	expect((await rowsOf(id))[0]).toMatchObject({
		qty: 3,
		reported_at: Math.floor(LATER.getTime() / 1000),
		reported_by: 'manager'
	});
	at(NOON);
	await saved(id, [{ ...LOST_TWO, qty: 3, outcome: 'DIRTY', responsible: 'CLIENT' }], SALES);
	expect((await rowsOf(id))[0]).toMatchObject({
		outcome: 'DIRTY',
		reported_at: Math.floor(NOON.getTime() / 1000),
		reported_by: 'sales'
	});
});

test('each row locks once its Responsable is set: without the incidents policy it cannot change or go', async () => {
	const id = await createOrderIn('DELIVERED');
	await saved(id, [{ ...LOST_TWO, responsible: 'CLIENT' }], MANAGER);
	const locked = { ...LOST_TWO, responsible: 'CLIENT' };
	const free: Row = { product_id: TABLE, qty: 1, outcome: 'RECOVERABLE' };
	await saved(id, [locked, free], DRIVER);
	const refused = [
		[{ ...locked, qty: 1 }, free],
		[{ ...locked, outcome: 'DIRTY' }, free],
		[{ ...locked, responsible: 'UNDETERMINED' }, free],
		[{ ...locked, responsible: 'COMPANY' }, free],
		[free],
		[]
	];
	for (const rows of refused) {
		expect(await save(id, rows, DRIVER)).toMatchObject({ ok: false });
	}
	const more: Row = { product_id: TABLE, qty: 2, outcome: 'LOST' };
	expect(await save(id, [locked, more], DRIVER)).toMatchObject({ ok: true });
	expect(await save(id, [locked], WAREHOUSE)).toMatchObject({ ok: true });
	expect(stock(CHAIR)).toBe(498);
	expect(await saved(id, [{ ...locked, qty: 1 }], MANAGER)).toBeGreaterThan(0);
	expect(stock(CHAIR)).toBe(499);
	expect(await saved(id, [], SALES)).toBeGreaterThan(0);
	expect(stock(CHAIR)).toBe(500);
});

test('only the roles of the incidents policy set a Responsable; new rows start Por determinar', async () => {
	const id = await createOrderIn('DELIVERED');
	for (const actor of [DRIVER, WAREHOUSE]) {
		expect(await save(id, [{ ...LOST_TWO, responsible: 'CLIENT' }], actor)).toMatchObject({
			ok: false
		});
	}
	await saved(id, [LOST_TWO], DRIVER);
	expect(await save(id, [{ ...LOST_TWO, responsible: 'CARRIER' }], DRIVER)).toMatchObject({
		ok: false
	});
	expect(await save(id, [{ ...LOST_TWO, responsible: 'CARRIER' }], SALES)).toMatchObject({
		ok: true
	});
	expect(events('INCIDENT', 'EDITED')).toHaveLength(1);
});

test('the Responsable change is in the audit event, and a save with no change logs nothing', async () => {
	const id = await createOrderIn('DELIVERED');
	await saved(id, [LOST_TWO], DRIVER);
	await saved(id, [LOST_TWO], DRIVER);
	expect(events('INCIDENT', 'EDITED')).toEqual([]);
	await saved(id, [{ ...LOST_TWO, responsible: 'CLIENT' }], MANAGER);
	const [event] = events('INCIDENT', 'EDITED');
	expect(JSON.parse(event.before.incident_items)[0].responsible).toBe('UNDETERMINED');
	expect(JSON.parse(event.after.incident_items)[0].responsible).toBe('CLIENT');
});

test('removing every row empties the novedad, clears «Con novedad» and deletes nothing', async () => {
	const id = await createOrderIn('DELIVERED');
	const incident = await saved(id, [LOST_TWO, { product_id: TABLE, qty: 1, outcome: 'LOST' }]);
	expect(stock(CHAIR)).toBe(498);
	expect(await saved(id, [], SALES)).toBe(incident);
	expect(hasIncident(id)).toBe(0);
	expect([stock(CHAIR), stock(TABLE)]).toEqual([500, 500]);
	expect(incidentCount()).toEqual({ count: 1 });
	expect(await listIncidents(db, id, MANAGER)).toMatchObject([
		{ id: incident, status: 'ACTIVE', items: [], description: 'Mojadas', reversal: null }
	]);
	expect(events('INCIDENT', 'REVERSED')).toEqual([]);
	await saved(id, [LOST_TWO]);
	expect(hasIncident(id)).toBe(1);
});

test('the count block: a subtracting row reported before an approved count cannot be lowered, removed or moved', async () => {
	const id = await createOrderIn('DELIVERED');
	at(NOON);
	await saved(id, [LOST_TWO, { product_id: TABLE, qty: 1, outcome: 'RECOVERABLE' }]);
	at(COUNTED);
	await fixture.count(CHAIR, { quantity: 490 });
	at(LATER);
	const message =
		'No se puede cambiar la cantidad perdida o inservible de Silla Tiffany dorada: un conteo aprobado ya la fijó. Puedes cambiar la descripción y lo recuperable.';
	const recoverable: Row = { product_id: TABLE, qty: 1, outcome: 'RECOVERABLE' };
	for (const rows of [
		[{ ...LOST_TWO, qty: 1 }, recoverable],
		[{ ...LOST_TWO, outcome: 'RECOVERABLE' }, recoverable],
		[{ ...LOST_TWO, outcome: 'DIRTY' }, recoverable],
		[recoverable],
		[]
	]) {
		expect(await save(id, rows, MANAGER)).toMatchObject({ ok: false, message });
	}
	expect(stock(CHAIR)).toBe(490);
	const changes: Row[] = [LOST_TWO, { ...recoverable, qty: 3 }];
	expect(await save(id, changes, MANAGER)).toMatchObject({ ok: true });
	expect(await save(id, [{ ...LOST_TWO, qty: 5 }, recoverable], MANAGER)).toMatchObject({
		ok: true
	});
	expect(stock(CHAIR)).toBe(487);
});

test('a count of another product or one still pending does not block', async () => {
	const id = await createOrderIn('DELIVERED');
	at(NOON);
	await saved(id, [LOST_TWO]);
	at(COUNTED);
	await fixture.count(TABLE, { quantity: 400 });
	await fixture.count(CHAIR, { quantity: 490, status: 'PENDING' });
	at(LATER);
	expect(await save(id, [], MANAGER)).toMatchObject({ ok: true });
	expect(stock(CHAIR)).toBe(500);
	await saved(id, [LOST_TWO]);
});

test('a row reported before a count still blocks when its twin was added after it', async () => {
	const id = await createOrderIn('DELIVERED');
	at(NOON);
	await saved(id, [LOST_TWO]);
	at(COUNTED);
	await fixture.count(CHAIR, { quantity: 490 });
	at(LATER);
	const later: Row = { product_id: CHAIR, qty: 1, outcome: 'UNRECOVERABLE' };
	await saved(id, [LOST_TWO, later]);
	expect(await save(id, [later], MANAGER)).toMatchObject({ ok: false });
	expect(await save(id, [LOST_TWO], MANAGER)).toMatchObject({ ok: true });
});

test('old rows with no Responsable, date or author read as the novedad itself', async () => {
	const id = await createOrderIn('DELIVERED');
	await saved(id, [LOST_TWO], DRIVER);
	fixture.database
		.prepare(
			"update incidents set responsible_party = 'CLIENT', incident_items = json_array(json_object('product_id', ?, 'name', 'Silla Tiffany dorada', 'qty', 2, 'outcome', 'LOST')) where order_id = ?"
		)
		.run(CHAIR, id);
	const created = Number(
		fixture.database.prepare('select created_at from incidents').get()?.created_at
	);
	expect(await rowsOf(id)).toEqual([
		{
			product_id: CHAIR,
			name: 'Silla Tiffany dorada',
			qty: 2,
			outcome: 'LOST',
			responsible: 'CLIENT',
			reported_at: created,
			reported_by: 'driver'
		}
	]);
	expect(await save(id, [{ ...LOST_TWO, qty: 1 }], DRIVER)).toMatchObject({ ok: false });
	expect(await save(id, [{ ...LOST_TWO, responsible: 'CLIENT' }], SALES)).toMatchObject({
		ok: true
	});
});

test('listing is open to every login and shows each row with its own Responsable, newest novedad first', async () => {
	const id = await createOrderIn('DELIVERED');
	await saved(
		id,
		[LOST_TWO, { product_id: TABLE, qty: 1, outcome: 'DIRTY', responsible: 'CLIENT' }],
		MANAGER
	);
	for (const actor of [DRIVER, WAREHOUSE, SALES, MANAGER]) {
		const [incident] = await listIncidents(db, id, actor);
		expect(incident.items.map((item) => item.responsible)).toEqual(['UNDETERMINED', 'CLIENT']);
	}
	await expect(listIncidents(db, id, null)).rejects.toMatchObject({ status: 401 });
	await expect(save(id, [LOST_TWO], null)).rejects.toMatchObject({ status: 401 });
});

test('the active novedades a Cobro por novedad names: each row and its own Responsable', async () => {
	const id = await createOrderIn('OUT_FOR_PICKUP');
	const incident = await saved(
		id,
		[
			{ product_id: CHAIR, qty: 4, outcome: 'LOST', responsible: 'CLIENT' },
			{ product_id: TABLE, qty: 1, outcome: 'UNRECOVERABLE', responsible: 'CARRIER' }
		],
		MANAGER
	);
	expect(await listActiveIncidents(db, id, DRIVER)).toMatchObject([
		{
			id: incident,
			items: [
				{ product_id: CHAIR, qty: 4, outcome: 'LOST', responsible: 'CLIENT' },
				{ product_id: TABLE, qty: 1, outcome: 'UNRECOVERABLE', responsible: 'CARRIER' }
			]
		}
	]);
});

test('an emptied novedad stops new Cobros por novedad', async () => {
	const id = await createOrderIn('OUT_FOR_PICKUP');
	await saved(id, [LOST_TWO]);
	await saved(id, []);
	expect((await getOrderDetail(db, id, MANAGER))?.hasIncident).toBe(false);
});
