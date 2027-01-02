import { isHttpError } from '@sveltejs/kit';
import type { DatabaseSync } from 'node:sqlite';
import { beforeEach, describe, expect, onTestFinished, test, vi } from 'vitest';
import { ROLE_REFUSED } from '#lib/allows.ts';
import { hasActiveExtension, INCIDENT_REFUSAL, isIncidentReportable } from '#lib/orders.ts';
import type { Role } from '#lib/roles.ts';
import type { Actor } from '../actor';
import type { SaveResult } from '../result';
import { actorWith, ADMIN, createFixture, DRIVER, MANAGER, SALES, WAREHOUSE } from '../db/fixture';
import { countStatements } from '../db/memory-d1';
import { getMovement, recordLinkedMovement, recordOffset, type CashConcept } from './cash';
import { getContact } from './contacts';
import { updateVacationSeasons } from './settings';
import {
	advanceOrder,
	cancelOrder,
	correctOrderStatus,
	checkOrderSchedule,
	convertQuote,
	createExtension,
	deliveryAttributesSchema,
	getAvailability,
	getDespachosAllows,
	getOrder,
	getOrderBilling,
	getOrderChange,
	getOrderDetail,
	getOrderDetails,
	getOrderFormOptions,
	getOrderPrintout,
	getOrderRequote,
	getOrderTimeline,
	getOrderWarnings,
	getPublicToken,
	listOrders,
	rescheduleTrips,
	updateOrder,
	type OrderAllows,
	type OrderStatus
} from './orders';
import { orderPaymentTarget, paymentOffer } from '#lib/payment-offer.ts';
import { recordPayment as recordPaymentIn } from './payments';
import { clientAttributesSchema, orderItemsSchema } from './priced-documents';
import type { MoneyRowKind } from './order-money';
import { addNote } from './notes';
import { getQuote, getSourceQuoteId } from './quotes';
import { saveIncident } from './incidents';
import { getReceivableDetail, issueReceivable } from './receivables';
import { getCashStatement } from './cash-handovers';
import { getTodaysDate } from '#lib/datetime.ts';
import { PAGE_SIZE } from '../query';

let db: D1Database;
let database: DatabaseSync;
let fixture: ReturnType<typeof createFixture>;

let LUZ_MARINA: number;
let WILSON: number;
let ABURRA: number;
let JORGE: number;
let CHAIRS: number;
let TABLES: number;
let GLASSES: number;
let INACTIVE_TABLECLOTH: number;

const aguardiente = { product_id: -1, name: ' Aguardiente ', qty: 10, unit_price: 50000 };

const address = { address_1: 'Calle 10 # 43-12, El Poblado', address_2: 'Salón Los Arrayanes' };

function designBrief() {
	return {
		client_id: LUZ_MARINA,
		client_name: 'Luz Marina Restrepo',
		client_phone: '310 442 8890',
		event_date: '2026-08-15',
		delivery_date: '2026-08-14',
		pickup_date: '2026-08-16',
		rental_days: 2,
		delivery_attributes: { method: 'COMPANY_DELIVERY', time: '14:00', ...address },
		pickup_attributes: { method: 'COMPANY_PICKUP', time: '08:00', ...address },
		order_items: [
			{ product_id: CHAIRS, qty: 120, unit_price: 2500 },
			{ product_id: TABLES, qty: 12, unit_price: 12000 },
			{ product_id: GLASSES, qty: 120, unit_price: 900 }
		],
		discount_percent: 10,
		transport_cost: 180000,
		deposit_amount: 200000
	};
}

function editedBrief() {
	return {
		...designBrief(),
		client_id: JORGE,
		client_name: 'Jorge Iván Betancur',
		pickup_date: '2026-08-17',
		rental_days: 3,
		pickup_attributes: {
			...address,
			method: 'EXTERNAL_CARRIER',
			time: '08:00',
			carrier_id: WILSON
		},
		order_items: [
			{ product_id: CHAIRS, qty: 100, unit_price: 2500 },
			{ product_id: GLASSES, qty: 120, unit_price: 1000 }
		],
		transport_cost: 150000,
		observations: 'Portón blanco después del puente'
	};
}

function extensionOfBrief() {
	return {
		...designBrief(),
		delivery_date: '2026-08-01',
		pickup_date: '2026-08-19',
		rental_days: 3,
		order_items: [{ product_id: CHAIRS, qty: 100, unit_price: 2500 }],
		discount_percent: 0,
		transport_cost: 60000,
		deposit_amount: 0
	};
}

let order1043: ReturnType<typeof designBrief>;
let edited1043: ReturnType<typeof editedBrief>;
let extension: ReturnType<typeof extensionOfBrief>;

beforeEach(async () => {
	fixture = createFixture();
	({ db, database } = fixture);
	LUZ_MARINA = await fixture.contact({ full_name: 'Luz Marina Restrepo', phone: '310 442 8890' });
	WILSON = await fixture.contact({
		full_name: 'Wilson Muñoz',
		phone: '311 908 5512',
		labels: ['TRANSPORTER']
	});
	ABURRA = await fixture.contact({
		full_name: 'Transportes Aburrá',
		phone: '300 555 0101',
		labels: ['TRANSPORTER']
	});
	JORGE = await fixture.contact({ full_name: 'Jorge Iván Betancur', phone: '300 771 2043' });
	const stocked = { category: 'CHAIRS_TABLES', total_quantity: '500' };
	CHAIRS = await fixture.product({
		...stocked,
		name: 'Silla Tiffany dorada',
		rental_price: '2.500'
	});
	TABLES = await fixture.product({
		...stocked,
		name: 'Mesa redonda 10 puestos',
		rental_price: '12.000'
	});
	GLASSES = await fixture.product({
		...stocked,
		name: 'Copa para vino tinto',
		rental_price: '900'
	});
	INACTIVE_TABLECLOTH = await fixture.product({
		...stocked,
		name: 'Mantel blanco',
		rental_price: '8.000',
		active: 'off'
	});
	order1043 = designBrief();
	edited1043 = editedBrief();
	extension = extensionOfBrief();
});

function create(fields: Record<string, unknown> = {}): Promise<number> {
	return fixture.order({ ...order1043, ...fields });
}

async function convert(input: object, actor: Actor = SALES) {
	const quote = await fixture.quote();
	return convertQuote(
		db,
		{ quote, order: { transport_cost: 0, deposit_amount: 0, ...input }, force: true },
		actor
	);
}

async function read(id: number) {
	const order = await getOrder(db, id, SALES);
	if (null === order) {
		throw new Error(`Order ${id} not found`);
	}
	return order;
}

function orderEvents() {
	return database
		.prepare("select action, before, after from events where entity_type = 'ORDER' order by id")
		.all()
		.map((event) => ({
			action: event.action,
			before: null === event.before ? null : JSON.parse(String(event.before)),
			after: JSON.parse(String(event.after))
		}));
}

test('creating stores the snapshots and works out the totals, ignoring any sent', async () => {
	const id = await create({ ...order1043, items_total: 1, order_total: 1 });
	const order = await read(id);
	expect(order).toMatchObject({
		status: 'CONFIRMED',
		hasIncident: false,
		client: { name: 'Luz Marina Restrepo', phone: '573104428890' },
		itemsTotal: 1104000,
		discount: 110400,
		discountPercent: 10,
		transportCost: 180000,
		orderTotal: 1173600,
		depositAmount: 200000,
		observations: null,
		parentOrderId: null
	});
	expect(order.items[0]).toEqual({
		product_id: CHAIRS,
		name: 'Silla Tiffany dorada',
		qty: 120,
		list_price: 2500,
		unit_price: 2500,
		line_total: 600000
	});
	expect(order.items.map((item) => item.line_total)).toEqual([600000, 288000, 216000]);
	expect(order.delivery).toEqual({
		method: 'COMPANY_DELIVERY',
		time: '14:00',
		...address,
		carrier: null
	});
});

test('getOrderDetail says whether the client carries Vetado', async () => {
	const id = await create();
	expect((await getOrderDetail(db, id, SALES))?.isClientBanned).toBe(false);
	await fixture.editContact(LUZ_MARINA, { labels: ['BANNED'] });
	expect((await getOrderDetail(db, id, SALES))?.isClientBanned).toBe(true);
});

test('a client carrying Vetado saves an order like any other, with no extra step', async () => {
	await fixture.editContact(LUZ_MARINA, { labels: ['BANNED'] });
	expect((await read(await create())).clientId).toBe(LUZ_MARINA);
});

test('the public token is 13 base36 characters, kept out of the CREATED event', async () => {
	const id = await create();
	const { public_token } = database.prepare('select public_token from orders').get() ?? {};
	expect(String(public_token)).toMatch(/^[0-9a-z]{13}$/);
	const [created] = orderEvents();
	expect(created).toMatchObject({ action: 'CREATED', before: null });
	expect(created.after).toMatchObject({ status: 'CONFIRMED', order_total: 1173600 });
	expect(created.after).not.toHaveProperty('public_token');
	expect(created.after).not.toHaveProperty('has_incident');
	expect((await read(id)).hasIncident).toBe(false);
});

test("the client's link token: in any status, never for WAREHOUSE or DRIVER", async () => {
	const id = await create();
	const { public_token } = database.prepare('select public_token from orders').get() ?? {};
	expect(await getPublicToken(db, id, SALES)).toBe(public_token);
	expect(await cancelOrder(db, { id, reason: 'El cliente aplazó el evento' }, SALES)).toMatchObject(
		{
			ok: true
		}
	);
	expect(await getPublicToken(db, id, SALES)).toBe(public_token);
	for (const role of ['WAREHOUSE', 'DRIVER'] satisfies Role[]) {
		await expect(getPublicToken(db, id, actorWith(role))).rejects.toSatisfy((thrown) =>
			isHttpError(thrown, 403)
		);
	}
});

test('renaming the client or a product, or repricing it, changes no saved order, an edit included', async () => {
	const id = await create();
	await fixture.editContact(LUZ_MARINA, { full_name: 'Luz Marina Restrepo de Gil' });
	await fixture.editProduct(CHAIRS, { name: 'Silla Tiffany', rental_price: '3.000' });
	expect((await read(id)).client.name).toBe('Luz Marina Restrepo');
	await updateOrder(db, { ...order1043, id, rental_days: 3 }, SALES);
	const edited = await read(id);
	expect(edited.client.name).toBe('Luz Marina Restrepo');
	expect(edited.items[0]).toMatchObject({ name: 'Silla Tiffany dorada', list_price: 2500 });
});

test('a line added in an edit takes the catalog name and price of that moment', async () => {
	const id = await create();
	const redTablecloth = await fixture.product({ name: 'Mantel rojo', rental_price: '7.000' });
	await fixture.editProduct(redTablecloth, { rental_price: '7.500' });
	const items = [
		...order1043.order_items,
		{ product_id: redTablecloth, qty: 12, unit_price: 7000 }
	];
	await updateOrder(db, { ...order1043, id, order_items: items }, SALES);
	expect((await read(id)).items[3]).toEqual({
		product_id: redTablecloth,
		name: 'Mantel rojo',
		qty: 12,
		list_price: 7500,
		unit_price: 7000,
		line_total: 168000
	});
});

test('lines: an empty list, a repeated product, a qty of 0 and an unknown key are refused', async () => {
	const [chairs, tables] = order1043.order_items;
	const refused = [
		[[], 'order_items'],
		[[chairs, { ...tables, product_id: CHAIRS }], 'order_items'],
		[[{ ...chairs, qty: 0 }], 'order_items.0.qty'],
		[[{ ...chairs, line_total: 1 }], 'order_items.0']
	] as const;
	for (const [lines, field] of refused) {
		const result = await convert({ ...order1043, order_items: lines });
		expect(result).toMatchObject({ ok: false, errors: { [field]: expect.any(String) } });
	}
	const stored = [{ product_id: 1, name: 'Silla', qty: 1, list_price: 0, unit_price: 0 }];
	expect(orderItemsSchema.safeParse(stored).success).toBe(false);
	const withExtraKey = [{ ...stored[0], line_total: 0, discount: 0 }];
	expect(orderItemsSchema.safeParse(withExtraKey).success).toBe(false);
	expect(orderItemsSchema.safeParse([{ ...stored[0], line_total: 0 }]).success).toBe(true);
});

test('a $0 line is a valid courtesy', async () => {
	const lines = [{ product_id: GLASSES, qty: 10, unit_price: 0 }];
	const id = await create({ ...order1043, order_items: lines, discount_percent: 0 });
	expect((await read(id)).items[0]).toMatchObject({
		list_price: 900,
		unit_price: 0,
		line_total: 0
	});
});

test("an inactive product can't be added; a line holding one deactivated since stays", async () => {
	const inactive = [
		...order1043.order_items,
		{ product_id: INACTIVE_TABLECLOTH, qty: 1, unit_price: 0 }
	];
	const refused = await convert({ ...order1043, order_items: inactive });
	expect(refused).toMatchObject({
		ok: false,
		errors: { 'order_items.3.product_id': expect.any(String) }
	});
	const id = await create();
	await fixture.editProduct(CHAIRS, { active: 'off' });
	const result = await updateOrder(db, { ...order1043, id, rental_days: 3 }, SALES);
	expect(result).toEqual({ ok: true, id });
	expect((await read(id)).items[0]).toMatchObject({ product_id: CHAIRS, line_total: 900000 });
});

test('the discount is a whole percentage of the items only, 0 to 100, with no subtotal check', async () => {
	for (const percent of [-1, 101, 10.5]) {
		const refused = await convert({ ...order1043, discount_percent: percent });
		expect(refused).toMatchObject({ ok: false, errors: { discount_percent: expect.any(String) } });
	}
	const whole = await read(await create({ ...order1043, discount_percent: 100 }));
	expect(whole).toMatchObject({ discount: 1104000, discountPercent: 100, orderTotal: 180000 });
	const none = await read(await create({ ...order1043, discount_percent: undefined }));
	expect(none).toMatchObject({ discount: 0, orderTotal: 1284000 });
	for (const field of ['transport_cost', 'deposit_amount']) {
		const result = await convert({ ...order1043, [field]: -1 });
		expect(result).toMatchObject({ ok: false, errors: { [field]: expect.any(String) } });
	}
});

test('a blank transport or deposit is refused on conversion, edit and extension; a typed 0 saves', async () => {
	const messages = {
		transport_cost: 'Escribe el transporte: 0 si no se cobra',
		deposit_amount: 'Escribe el depósito: 0 si no se pide'
	};
	const parent = await create({ status: 'DELIVERED' });
	const id = await create();
	const attempts = async (blank: object) => [
		await convert({ ...order1043, ...blank }),
		await updateOrder(db, { ...edited1043, id, ...blank }, SALES),
		await extend(parent, { ...extension, ...blank })
	];
	for (const [field, message] of Object.entries(messages)) {
		const refused = [
			...(await attempts({ [field]: undefined })),
			...(await attempts({ [field]: null }))
		];
		expect(refused).toHaveLength(6);
		for (const result of refused) {
			expect(result).toMatchObject({ ok: false, errors: { [field]: message } });
		}
	}
	const zeros = { transport_cost: 0, deposit_amount: 0 };
	for (const result of await attempts(zeros)) {
		expect(result).toMatchObject({ ok: true });
	}
	expect(await read(id)).toMatchObject({ transportCost: 0, depositAmount: 0 });
});

test('a non-whole transport or deposit keeps its message on all three', async () => {
	const parent = await create({ status: 'DELIVERED' });
	const id = await create();
	const whole = {
		transport_cost: 'Escribe el transporte en pesos',
		deposit_amount: 'Escribe el depósito en pesos'
	};
	for (const [field, message] of Object.entries(whole)) {
		const bad = { [field]: 1000.5 };
		for (const result of [
			await convert({ ...order1043, ...bad }),
			await updateOrder(db, { ...edited1043, id, ...bad }, SALES),
			await extend(parent, { ...extension, ...bad })
		]) {
			expect(result).toMatchObject({ ok: false, errors: { [field]: message } });
		}
	}
});

test("editing the lines or the rental days recalculates the discount's pesos from its percentage", async () => {
	const id = await create();
	await updateOrder(db, { ...order1043, id, rental_days: 3 }, SALES);
	expect(await read(id)).toMatchObject({ itemsTotal: 1656000, discount: 165600 });
	const lines = [{ product_id: CHAIRS, qty: 1, unit_price: 61727 }];
	await updateOrder(db, { ...order1043, id, rental_days: 2, order_items: lines }, SALES);
	expect(await read(id)).toMatchObject({ itemsTotal: 123454, discount: 12345, orderTotal: 291109 });
});

test('rental days are at least 1; a delivery after the pickup fails on its field; the event date is free', async () => {
	const noDays = await convert({ ...order1043, rental_days: 0 });
	expect(noDays).toMatchObject({ ok: false, errors: { rental_days: expect.any(String) } });
	const early = await convert({ ...order1043, pickup_date: '2026-08-13' });
	expect(early).toMatchObject({ ok: false, errors: { delivery_date: expect.any(String) } });
	const sameDay = { ...order1043, pickup_date: '2026-08-14', event_date: '2026-09-01' };
	expect(await convert(sameDay)).toEqual({ ok: true, id: expect.any(Number) });
});

test('an external carrier is required, must exist and be a transporter; each direction may have its own', async () => {
	const external = { ...order1043.delivery_attributes, method: 'EXTERNAL_CARRIER' };
	for (const carrierId of [undefined, 99, JORGE]) {
		const delivery = { ...external, carrier_id: carrierId };
		const result = await convert({ ...order1043, delivery_attributes: delivery });
		expect(result).toMatchObject({
			ok: false,
			errors: { 'delivery_attributes.carrier_id': expect.any(String) }
		});
	}
	const id = await create({
		...order1043,
		delivery_attributes: { ...external, carrier_id: WILSON },
		pickup_attributes: { ...external, method: 'EXTERNAL_CARRIER', carrier_id: ABURRA }
	});
	const order = await read(id);
	expect(order.delivery.carrier).toEqual({
		id: WILSON,
		name: 'Wilson Muñoz',
		phone: '573119085512',
		whatsapp: null
	});
	expect(order.pickup.carrier).toEqual({
		id: ABURRA,
		name: 'Transportes Aburrá',
		phone: '573005550101',
		whatsapp: null
	});
});

test('any other method saves no carrier, even when one is sent', async () => {
	const delivery = { ...order1043.delivery_attributes, carrier_id: WILSON };
	const id = await create({ ...order1043, delivery_attributes: delivery });
	expect((await read(id)).delivery.carrier).toBeNull();
});

test('an order is edited through DELIVERED; on its way back, completed or cancelled the save is refused', async () => {
	const id = await create({ status: 'DELIVERED' });
	expect(await updateOrder(db, { ...order1043, id, rental_days: 3 }, SALES)).toEqual({
		ok: true,
		id
	});
	const refuses = async (orderId: number) => {
		const result = await updateOrder(db, { ...order1043, id: orderId, rental_days: 4 }, SALES);
		expect(result).toMatchObject({ ok: false });
	};
	await fixture.advanceTo(id, 'OUT_FOR_PICKUP');
	await refuses(id);
	await fixture.advanceTo(id, 'COMPLETED');
	await refuses(id);
	const cancelled = await create({ status: 'CANCELLED' });
	await refuses(cancelled);
	expect((await read(id)).rentalDays).toBe(3);
	expect((await read(cancelled)).rentalDays).toBe(2);
	expect(await updateOrder(db, { ...order1043, id: 99 }, SALES)).toMatchObject({ ok: false });
});

test('an edit logs only the changed fields; a save with no change logs nothing', async () => {
	const id = await create();
	await updateOrder(db, { ...order1043, id }, SALES);
	expect(orderEvents()).toHaveLength(1);
	await updateOrder(db, { ...order1043, id, rental_days: 3 }, SALES);
	const edited = orderEvents()[1];
	expect(edited.action).toBe('EDITED');
	expect(Object.keys(edited.after).sort()).toEqual([
		'attributes',
		'items_total',
		'order_items',
		'order_total',
		'rental_days'
	]);
	expect(edited.before).toMatchObject({ rental_days: 2, items_total: 1104000 });
	expect(edited.after).toMatchObject({ rental_days: 3, items_total: 1656000 });
});

test('changing the client changes client_id and its snapshot together, both logged', async () => {
	const id = await create();
	const jorge = { client_id: JORGE, client_name: 'Jorge Iván Betancur' };
	await updateOrder(db, { ...order1043, id, ...jorge }, SALES);
	expect(await read(id)).toMatchObject({
		clientId: JORGE,
		client: { name: 'Jorge Iván Betancur', phone: '573007712043' }
	});
	const edited = orderEvents()[1];
	expect(Object.keys(edited.after).sort()).toEqual(['client_attributes', 'client_id']);
	const unknown = await updateOrder(db, { ...order1043, id, client_id: 99 }, SALES);
	expect(unknown).toMatchObject({ ok: false, errors: { client_id: expect.any(String) } });
});

const IN_AUGUST = new Date('2026-08-20T15:00:00Z');

async function billed(
	status: OrderStatus = 'CONFIRMED',
	others: number[] = []
): Promise<[number, number]> {
	vi.useFakeTimers({ toFake: ['Date'] });
	onTestFinished(() => {
		vi.useRealTimers();
	});
	vi.setSystemTime(IN_AUGUST);
	const id = await create({ status });
	const result = await issueReceivable(
		db,
		{ orders: [id, ...others], payment_terms: 'Contado' },
		SALES
	);
	if (!result.ok) {
		throw new Error(result.message);
	}
	return [id, result.id];
}

function receivableEvents() {
	return database
		.prepare("select action, entity_id, before, after from events where entity_type = 'RECEIVABLE'")
		.all()
		.map((event) => ({
			action: event.action,
			entityId: event.entity_id,
			before: null === event.before ? null : JSON.parse(String(event.before)),
			after: JSON.parse(String(event.after))
		}));
}

function receivableClient(id: number) {
	return database.prepare('select client_id from receivables where id = ?').get(id)?.client_id;
}

const jorgeAsClient = () => ({ client_id: JORGE, client_name: 'Jorge Iván Betancur' });

test.each(['CONFIRMED', 'PICKED', 'OUT_FOR_DELIVERY', 'DELIVERED'] satisfies OrderStatus[])(
	'a billed %s order saves an edit of its lines, and its cuenta reads the new total',
	async (status) => {
		const [id, receivableId] = await billed(status);
		const totalOf = async () => (await getReceivableDetail(db, receivableId, SALES))?.total;
		expect(await totalOf()).toBe(1173600);
		const lines = [{ product_id: CHAIRS, qty: 100, unit_price: 2500 }];
		const result = await updateOrder(db, { ...order1043, id, order_items: lines }, SALES);
		expect(result).toEqual({ ok: true, id });
		expect(await totalOf()).toBe(500000 - 50000 + 180000);
	}
);

test("Gerente's late edit of a billed COMPLETED order's lines updates its total, balance and cuenta", async () => {
	const [id, receivableId] = await billed('COMPLETED');
	const lines = [{ product_id: CHAIRS, qty: 100, unit_price: 2500 }];
	const result = await updateOrder(db, { ...order1043, id, order_items: lines }, MANAGER);
	expect(result).toEqual({ ok: true, id });
	const lateTotal = 500000 - 50000 + 180000;
	expect((await read(id)).orderTotal).toBe(lateTotal);
	expect((await money(id)).balance).toBe(lateTotal);
	expect((await getReceivableDetail(db, receivableId, SALES))?.total).toBe(lateTotal);
	expect(orderEvents().at(-1)).toMatchObject({
		action: 'EDITED',
		before: { order_total: 1173600 },
		after: { order_total: lateTotal }
	});
	expect(await modifiedAfterStagingAt(id)).toEqual(expect.any(Number));
});

test("Admin's late edit of an OUT_FOR_PICKUP order on a cuenta with others keeps its client", async () => {
	const other = await create();
	const [id, receivableId] = await billed('OUT_FOR_PICKUP', [other]);
	const changed = { ...order1043, id, ...jorgeAsClient() };
	expect(await updateOrder(db, changed, ADMIN)).toMatchObject({
		ok: false,
		errors: { client_id: expect.stringContaining(`Nº ${receivableId}`) }
	});
	expect(await updateOrder(db, { ...order1043, id, rental_days: 3 }, ADMIN)).toEqual({
		ok: true,
		id
	});
	expect(await read(id)).toMatchObject({ clientId: LUZ_MARINA, rentalDays: 3 });
});

test("the cuenta's only order changes the cuenta's client in the same save, logged", async () => {
	const [id, receivableId] = await billed();
	expect(await updateOrder(db, { ...order1043, id, ...jorgeAsClient() }, SALES)).toEqual({
		ok: true,
		id
	});
	expect((await read(id)).clientId).toBe(JORGE);
	expect(receivableClient(receivableId)).toBe(JORGE);
	expect(receivableEvents().at(-1)).toEqual({
		action: 'EDITED',
		entityId: receivableId,
		before: { client_id: LUZ_MARINA },
		after: { client_id: JORGE }
	});
	const detail = await getReceivableDetail(db, receivableId, SALES);
	expect(detail?.client.name).toBe('Jorge Iván Betancur');
	expect(database.prepare('select count(*) as count from receivables').get()?.count).toBe(1);
});

test("«Cliente nuevo» on the cuenta's only order becomes the cuenta's client", async () => {
	const [id, receivableId] = await billed();
	const newClient = { client_id: null, client_name: 'Gloria Patiño', client_phone: '3001234567' };
	expect(await updateOrder(db, { ...order1043, id, ...newClient }, SALES)).toEqual({
		ok: true,
		id
	});
	const { clientId } = await read(id);
	expect(clientId).not.toBe(LUZ_MARINA);
	expect(receivableClient(receivableId)).toBe(clientId);
	expect(receivableEvents().at(-1)).toMatchObject({
		action: 'EDITED',
		before: { client_id: LUZ_MARINA },
		after: { client_id: clientId }
	});
});

test("an edit that keeps a billed order's client leaves its cuenta untouched", async () => {
	const [id, receivableId] = await billed();
	await updateOrder(db, { ...order1043, id, rental_days: 3 }, SALES);
	expect(receivableClient(receivableId)).toBe(LUZ_MARINA);
	expect(receivableEvents().map(({ action }) => action)).toEqual(['CREATED']);
});

test("a cuenta's order with others keeps its client: the change is refused", async () => {
	const other = await create();
	const [id, receivableId] = await billed('CONFIRMED', [other]);
	const result = await updateOrder(
		db,
		{ ...order1043, id, ...jorgeAsClient(), rental_days: 3 },
		SALES
	);
	expect(result).toEqual({
		ok: false,
		message: expect.any(String),
		errors: {
			client_id: `Retire el pedido de la cuenta de cobro Nº ${receivableId} antes de cambiar el cliente.`
		}
	});
	expect(await read(id)).toMatchObject({ clientId: LUZ_MARINA, rentalDays: 2 });
	expect(receivableClient(receivableId)).toBe(LUZ_MARINA);
	const kept = await updateOrder(db, { ...order1043, id, rental_days: 3 }, SALES);
	expect(kept).toEqual({ ok: true, id });
});

test("the order form's billing: the cuenta's number, and whether it bills other orders", async () => {
	const alone = await create();
	expect(await getOrderBilling(db, await read(alone), SALES)).toBeNull();
	const [id, receivableId] = await billed();
	expect(await getOrderBilling(db, await read(id), SALES)).toMatchObject({
		receivableId,
		clientId: LUZ_MARINA,
		hasOtherOrders: false
	});
	const [shared, sharedId] = await billed('CONFIRMED', [alone]);
	expect(await getOrderBilling(db, await read(shared), SALES)).toMatchObject({
		receivableId: sharedId,
		hasOtherOrders: true
	});
	await expect(getOrderBilling(db, await read(id), WAREHOUSE)).rejects.toSatisfy((thrown) =>
		isHttpError(thrown, 403)
	);
});

test('WAREHOUSE and DRIVER get a 403 creating, editing or reading an order', async () => {
	const id = await create();
	for (const role of ['WAREHOUSE', 'DRIVER'] satisfies Role[]) {
		const actor = actorWith(role);
		const refusals = await Promise.all([
			convert(order1043, actor).catch((caught: unknown) => caught),
			updateOrder(db, { ...order1043, id }, actor).catch((caught: unknown) => caught),
			getOrder(db, id, actor).catch((caught: unknown) => caught)
		]);
		for (const refusal of refusals) {
			expect(isHttpError(refusal, 403)).toBe(true);
		}
	}
});

type Booking = {
	status: OrderStatus;
	delivery: string;
	pickup: string;
	qty: number;
	force?: boolean;
};

function book({ status, delivery, pickup, qty, force = false }: Booking): Promise<number> {
	const lines = [{ product_id: CHAIRS, qty, unit_price: 2500 }];
	const dates = { delivery_date: delivery, pickup_date: pickup, event_date: delivery };
	return create({ ...dates, order_items: lines, discount_percent: 0, status, force });
}

async function chairsAvailable(range: object): Promise<number | undefined> {
	const availability = await getAvailability(db, { ...range, product_ids: [CHAIRS] }, SALES);
	return availability.find(({ productId }) => CHAIRS === productId)?.available;
}

test('only orders holding their products subtract: not a cancelled or a completed one', async () => {
	for (const status of ['CANCELLED', 'COMPLETED'] satisfies OrderStatus[]) {
		await book({ status, delivery: '2026-08-14', pickup: '2026-08-16', qty: 100 });
	}
	const range = { delivery_date: '2026-08-15', pickup_date: '2026-08-15' };
	expect(await chairsAvailable(range)).toBe(500);
	await book({ status: 'CONFIRMED', delivery: '2026-08-14', pickup: '2026-08-16', qty: 100 });
	expect(await chairsAvailable(range)).toBe(400);
});

test('an order subtracts on its delivery day and on its pickup day, both included', async () => {
	await book({ status: 'PICKED', delivery: '2026-08-14', pickup: '2026-08-16', qty: 100 });
	const day = (date: string) => chairsAvailable({ delivery_date: date, pickup_date: date });
	expect(await day('2026-08-13')).toBe(500);
	expect(await day('2026-08-14')).toBe(400);
	expect(await day('2026-08-16')).toBe(400);
	expect(await day('2026-08-17')).toBe(500);
});

test("a range's availability is its tightest day, and an overbooked product comes back negative", async () => {
	await book({ status: 'CONFIRMED', delivery: '2026-08-10', pickup: '2026-08-12', qty: 300 });
	const overbooking = { delivery: '2026-08-12', pickup: '2026-08-14', qty: 250, force: true };
	await book({ status: 'DELIVERED', ...overbooking });
	const range = { delivery_date: '2026-08-08', pickup_date: '2026-08-20' };
	expect(await chairsAvailable(range)).toBe(-50);
	const availability = await getAvailability(
		db,
		{ ...range, product_ids: [CHAIRS, TABLES] },
		SALES
	);
	expect(availability).toEqual([
		{ productId: CHAIRS, available: -50 },
		{ productId: TABLES, available: 500 }
	]);
});

test('the order being edited leaves its own lines out', async () => {
	const id = await book({
		status: 'CONFIRMED',
		delivery: '2026-08-14',
		pickup: '2026-08-16',
		qty: 120
	});
	const range = { delivery_date: '2026-08-14', pickup_date: '2026-08-16' };
	expect(await chairsAvailable(range)).toBe(380);
	expect(await chairsAvailable({ ...range, order_id: String(id) })).toBe(500);
});

const ASSUMPTION = { date: '2026-08-17', label: 'La Asunción de la Virgen' };

const trips = {
	delivery_date: '2026-08-14',
	delivery_time: '14:00',
	pickup_date: '2026-08-16',
	pickup_time: '09:00'
};

test('a delivery or a pickup on a holiday warns; an event on one shows nothing', async () => {
	const warnings = (input: object) => getOrderWarnings(db, { ...trips, ...input }, SALES);
	expect((await warnings({})).holidays).toEqual([]);
	expect((await warnings({ pickup_date: '2026-08-17' })).holidays).toEqual([
		{ trip: 'PICKUP', ...ASSUMPTION }
	]);
	const onDelivery = { delivery_date: '2026-08-17', pickup_date: '2026-08-18' };
	expect((await warnings(onDelivery)).holidays).toEqual([{ trip: 'DELIVERY', ...ASSUMPTION }]);
	expect((await warnings({ event_date: '2026-08-17' })).holidays).toEqual([]);
});

test('warnings carry the holidays only; a same-time trip no longer clashes', async () => {
	await create();
	const atItsDelivery = {
		pickup_date: '2026-08-14',
		pickup_time: '14:00',
		delivery_date: '2026-08-13'
	};
	const warnings = await getOrderWarnings(db, { ...trips, ...atItsDelivery }, SALES);
	expect(warnings).toEqual({ holidays: [] });
});

const FRANJA_MESSAGE = 'Escoge la franja: mañana o tarde';

async function saveAs(actor: Actor, id: number | null, fields: Record<string, unknown>) {
	const brief = { ...order1043, ...fields };
	if (null === id) {
		return convert(brief, actor);
	}
	return updateOrder(db, { ...brief, id }, actor);
}

function pickupOf(id: number) {
	const row = database.prepare('select pickup_attributes as a from orders where id = ?').get(id);
	return JSON.parse(String(row?.a));
}

const EXACT_MESSAGE = 'La hora exacta solo se cambia en despachos';

const BOTH_ROLES = [
	['a manager', MANAGER],
	['Ventas', SALES]
] as const;

async function setPickupTime(id: number, time: string) {
	await rescheduleTrips(db, { id, pickup_time: time }, DRIVER);
}

function tripsAt(delivery: string | null, pickup: string | null) {
	return {
		delivery_attributes: { ...order1043.delivery_attributes, time: delivery },
		pickup_attributes: { ...order1043.pickup_attributes, time: pickup }
	};
}

async function extensionSaver(actor: Actor, trips: Record<string, unknown>) {
	const parent = await create({ status: 'DELIVERED' });
	return extend(parent, { ...extension, ...trips }, actor);
}

const FORM_SAVERS = {
	conversion: (actor: Actor, trips: Record<string, unknown>) => saveAs(actor, null, trips),
	edit: async (actor: Actor, trips: Record<string, unknown>) =>
		saveAs(actor, await create(), trips),
	extension: extensionSaver
};

describe.each(Object.entries(FORM_SAVERS))('the order form on %s', (_, save) => {
	test.each(BOTH_ROLES)('%s needs a Franja on each trip, with no clock time', async (_, actor) => {
		const clock = await save(actor, tripsAt('08:00', '09:00'));
		expect(clock).toMatchObject({
			ok: false,
			errors: { 'pickup_attributes.time': FRANJA_MESSAGE }
		});
		const empty = await save(actor, tripsAt(null, '14:00'));
		expect(empty).toMatchObject({
			ok: false,
			errors: { 'delivery_attributes.time': FRANJA_MESSAGE }
		});
	});

	test.each(BOTH_ROLES)('%s saves a Franja unmarked', async (_, actor) => {
		const saved = await save(actor, tripsAt('08:00', '14:00'));
		expect(saved).toMatchObject({ ok: true });
		const id = (saved as { id: number }).id;
		expect(pickupOf(id)).toMatchObject({ time: '14:00' });
		expect(pickupOf(id)).not.toHaveProperty('driver_set');
	});
});

describe.each(BOTH_ROLES)('an exact time saved on an order, edited by %s', (_, actor) => {
	test('is kept with its mark across any edit, a date change included', async () => {
		const id = await create();
		await setPickupTime(id, '10:30');
		const same = tripsAt('14:00', '10:30');
		expect(await saveAs(actor, id, same)).toMatchObject({ ok: true });
		expect(pickupOf(id)).toMatchObject({ time: '10:30' });
		const moved = { ...same, pickup_date: '2026-08-17' };
		expect(await saveAs(actor, id, moved)).toMatchObject({ ok: true });
		expect(pickupOf(id)).toMatchObject({ time: '10:30', driver_set: true });
	});

	test('refuses any other time, a Franja included, with or without a date change', async () => {
		const id = await create();
		await setPickupTime(id, '10:30');
		for (const time of ['14:00', '11:15', null]) {
			for (const extra of [{}, { pickup_date: '2026-08-17' }]) {
				expect(await saveAs(actor, id, { ...tripsAt('14:00', time), ...extra })).toMatchObject({
					ok: false,
					errors: { 'pickup_attributes.time': EXACT_MESSAGE }
				});
			}
		}
		expect(pickupOf(id)).toMatchObject({ time: '10:30', driver_set: true });
	});
});

test("a stale form's Franja never overwrites the time a driver set meanwhile", async () => {
	const id = await create();
	const staleForm = tripsAt('14:00', '14:00');
	await rescheduleTrips(db, { id, pickup_date: '2026-08-16', pickup_time: '10:30' }, DRIVER);
	for (const actor of [MANAGER, SALES]) {
		expect(await saveAs(actor, id, staleForm)).toMatchObject({
			ok: false,
			errors: { 'pickup_attributes.time': EXACT_MESSAGE }
		});
	}
	expect(pickupOf(id)).toMatchObject({ time: '10:30', driver_set: true });
});

test('a marked 8:00 a.m. is an exact time too: a Franja cannot replace it', async () => {
	const id = await create();
	await setPickupTime(id, '08:00');
	expect(await saveAs(SALES, id, tripsAt('14:00', '14:00'))).toMatchObject({
		ok: false,
		errors: { 'pickup_attributes.time': EXACT_MESSAGE }
	});
	expect(await saveAs(SALES, id, tripsAt('14:00', '08:00'))).toMatchObject({ ok: true });
	expect(pickupOf(id)).toMatchObject({ time: '08:00', driver_set: true });
});

const BLANKS = { transport_cost: undefined, deposit_amount: undefined };
const DEPOSIT_MESSAGE = 'Escribe el depósito: 0 si no se pide';
const TRANSPORT_MESSAGE = 'Escribe el transporte: 0 si no se cobra';

describe.each(Object.entries(FORM_SAVERS))('one save on %s reports every error', (_, save) => {
	test('both Franjas, the transport and the deposit blank return the four errors', async () => {
		const result = await save(SALES, { ...tripsAt(null, null), ...BLANKS });
		expect(result).toMatchObject({
			ok: false,
			errors: {
				'delivery_attributes.time': FRANJA_MESSAGE,
				'pickup_attributes.time': FRANJA_MESSAGE,
				transport_cost: TRANSPORT_MESSAGE,
				deposit_amount: DEPOSIT_MESSAGE
			}
		});
	});

	test('only the two Franjas blank return both errors', async () => {
		expect(await save(SALES, tripsAt(null, null))).toMatchObject({
			ok: false,
			errors: {
				'delivery_attributes.time': FRANJA_MESSAGE,
				'pickup_attributes.time': FRANJA_MESSAGE
			}
		});
	});

	test('a blank deposit with a Franja picked refuses only the deposit', async () => {
		const result = await save(SALES, {
			...tripsAt('08:00', '14:00'),
			deposit_amount: undefined
		});
		expect(result).toMatchObject({ ok: false, errors: { deposit_amount: DEPOSIT_MESSAGE } });
		expect(Object.keys((result as { errors: object }).errors)).toEqual(['deposit_amount']);
	});

	test('a malformed time keeps its own message', async () => {
		const result = await save(SALES, tripsAt('8 am', null));
		expect(result).toMatchObject({
			ok: false,
			errors: {
				'delivery_attributes.time': 'Escribe la hora como 2:30 p.m.',
				'pickup_attributes.time': FRANJA_MESSAGE
			}
		});
	});
});

test('a stale form over an exact time with a blank deposit returns both errors, the time stays', async () => {
	const id = await create();
	await setPickupTime(id, '10:30');
	const result = await saveAs(SALES, id, {
		...tripsAt('14:00', '14:00'),
		deposit_amount: undefined
	});
	expect(result).toMatchObject({
		ok: false,
		errors: { 'pickup_attributes.time': EXACT_MESSAGE, deposit_amount: DEPOSIT_MESSAGE }
	});
	expect(pickupOf(id)).toMatchObject({ time: '10:30', driver_set: true });
});

test('an edit of a locked trip with a blank deposit reports its date change next to the deposit', async () => {
	const id = await create({ status: 'DELIVERED' });
	const result = await saveAs(SALES, id, {
		...tripsAt('14:00', '14:00'),
		delivery_date: '2026-08-12',
		deposit_amount: undefined
	});
	expect(result).toMatchObject({
		ok: false,
		errors: { deposit_amount: DEPOSIT_MESSAGE, delivery_date: expect.any(String) }
	});
});

test('a form with blank fields keeps the missing and not-editable refusals', async () => {
	const blank = { ...order1043, ...tripsAt(null, null), ...BLANKS };
	expect(await updateOrder(db, { ...blank, id: 9999 }, SALES)).toMatchObject({
		ok: false,
		message: 'Ese pedido no existe',
		errors: {}
	});
	const cancelled = await create({ status: 'CANCELLED' });
	expect(await updateOrder(db, { ...blank, id: cancelled }, SALES)).toMatchObject({
		ok: false,
		errors: {}
	});
	const original = await create({ status: 'CONFIRMED' });
	expect(
		await createExtension(db, { ...blank, parent_order_id: String(original) }, SALES)
	).toMatchObject({
		ok: false,
		errors: {}
	});
	expect(await createExtension(db, { ...blank, parent_order_id: '9999' }, SALES)).toMatchObject({
		ok: false,
		errors: {}
	});
});

test('a form with blank fields keeps the missing and unconvertible quote refusals', async () => {
	const blank = { ...order1043, ...tripsAt(null, null), ...BLANKS };
	expect(await convertQuote(db, { quote: 9999, order: blank }, SALES)).toMatchObject({
		ok: false,
		errors: {}
	});
	const quote = await fixture.quote();
	await convertQuote(db, { quote, order: order1043, force: true }, SALES);
	expect(await convertQuote(db, { quote, order: blank }, SALES)).toMatchObject({
		ok: false,
		errors: {}
	});
});

describe.each(Object.entries(FORM_SAVERS))('a malformed form on %s', (_, save) => {
	const malformed = [
		['a null trip', () => ({ delivery_attributes: null, pickup_attributes: null })],
		[
			'a non-string time',
			() => ({
				delivery_attributes: { ...order1043.delivery_attributes, time: 8 },
				pickup_attributes: { ...order1043.pickup_attributes, time: { at: '8' } }
			})
		],
		['a non-string date', () => ({ delivery_date: 5, pickup_date: ['2026-08-10'] })],
		['a string for the trips', () => ({ delivery_attributes: 'x', pickup_attributes: 'y' })]
	] as const;

	test.each(malformed)('%s comes back as a refusal', async (_, fields) => {
		expect(await save(SALES, fields())).toMatchObject({ ok: false });
	});

	test('missing trip attributes come back as a refusal', async () => {
		const missing = { delivery_attributes: undefined, pickup_attributes: undefined };
		expect(await save(SALES, missing)).toMatchObject({ ok: false });
	});
});

test('a form that is null or not an object comes back as a refusal', async () => {
	const quote = await fixture.quote();
	for (const form of [null, 'text', 7, []]) {
		expect(await convertQuote(db, { quote, order: form }, SALES)).toMatchObject({ ok: false });
		expect(await updateOrder(db, form, SALES)).toMatchObject({ ok: false });
		expect(await createExtension(db, form, SALES)).toMatchObject({ ok: false });
	}
});

test('a locked trip keeps its time for every role, as before', async () => {
	const id = await create({ status: 'COMPLETED' });
	expect(await saveAs(SALES, id, tripsAt('08:00', '14:00'))).toMatchObject({ ok: false });
	expect(await saveAs(MANAGER, id, tripsAt('08:00', '14:00'))).toMatchObject({ ok: true });
});

test('an order saves overbooked and on a holiday, all at once', async () => {
	await book({ status: 'CONFIRMED', delivery: '2026-08-17', pickup: '2026-08-18', qty: 450 });
	const lines = [{ product_id: CHAIRS, qty: 100, unit_price: 2500 }];
	const dates = {
		delivery_date: '2026-08-17',
		pickup_date: '2026-08-18',
		event_date: '2026-08-17'
	};
	const id = await create({ ...order1043, ...dates, order_items: lines, discount_percent: 0 });
	const range = { ...dates, order_id: id };
	expect(await chairsAvailable(range)).toBe(50);
	const warnings = await getOrderWarnings(
		db,
		{ ...range, delivery_time: '14:00', pickup_time: '09:00' },
		SALES
	);
	expect(warnings.holidays).toHaveLength(1);
	expect((await read(id)).items[0].qty).toBe(100);
});

test('WAREHOUSE and DRIVER get a 403 asking for availability or warnings', async () => {
	for (const role of ['WAREHOUSE', 'DRIVER'] satisfies Role[]) {
		const actor = actorWith(role);
		const range = { delivery_date: '2026-08-14', pickup_date: '2026-08-16', product_ids: [CHAIRS] };
		await expect(getAvailability(db, range, actor)).rejects.toSatisfy((thrown) =>
			isHttpError(thrown, 403)
		);
		await expect(getOrderWarnings(db, range, actor)).rejects.toSatisfy((thrown) =>
			isHttpError(thrown, 403)
		);
	}
});

async function status(id: number): Promise<string> {
	return (await read(id)).status;
}

test('cancelling asks for a reason, kept in its CANCELLED event; the cancelled order is read-only', async () => {
	const id = await create();
	const noReason = await cancelOrder(db, { id, reason: '  ' }, SALES);
	expect(noReason).toMatchObject({ ok: false, errors: { reason: expect.any(String) } });
	expect(await cancelOrder(db, { id, reason: 'El cliente aplazó el evento' }, SALES)).toEqual({
		ok: true,
		id
	});
	const cancelled = database
		.prepare("select action, before, after, reason from events where action = 'CANCELLED'")
		.get();
	expect(cancelled).toEqual({
		action: 'CANCELLED',
		before: '{"status":"CONFIRMED"}',
		after: '{"status":"CANCELLED"}',
		reason: 'El cliente aplazó el evento'
	});
	expect(await updateOrder(db, { ...order1043, id }, SALES)).toMatchObject({ ok: false });
});

test('a delivered order can no longer be cancelled', async () => {
	const id = await create({ status: 'DELIVERED' });
	const result = await cancelOrder(db, { id, reason: 'Ya no lo quiere' }, ADMIN);
	expect(result).toMatchObject({ ok: false });
	expect(await status(id)).toBe('DELIVERED');
});

test('WAREHOUSE marks PICKED: operational transitions are open to every role', async () => {
	const id = await create();
	expect(await advanceOrder(db, { id, status: 'PICKED' }, WAREHOUSE)).toEqual({ ok: true, id });
	expect(await advanceOrder(db, { id, status: 'OUT_FOR_DELIVERY' }, DRIVER)).toEqual({
		ok: true,
		id
	});
	expect(orderEvents().at(-1)).toMatchObject({
		action: 'STATUS_CHANGED',
		after: { status: 'OUT_FOR_DELIVERY' }
	});
});

test('WAREHOUSE and DRIVER cannot cancel an order', async () => {
	const id = await create();
	for (const actor of [WAREHOUSE, DRIVER]) {
		const attempt = cancelOrder(db, { id, reason: 'No contesta' }, actor);
		await expect(attempt).rejects.toSatisfy((thrown) => isHttpError(thrown, 403));
	}
	expect(await status(id)).toBe('CONFIRMED');
});

test('the operational path cannot cancel, whoever asks', async () => {
	const id = await create();
	for (const target of ['CONFIRMED', 'CANCELLED']) {
		const result = await advanceOrder(db, { id, status: target }, ADMIN);
		expect(result).toMatchObject({ ok: false, errors: { status: expect.any(String) } });
	}
	expect(await status(id)).toBe('CONFIRMED');
});

test('an order cancels from CONFIRMED, PICKED and OUT_FOR_DELIVERY', async () => {
	for (const from of ['CONFIRMED', 'PICKED', 'OUT_FOR_DELIVERY'] satisfies OrderStatus[]) {
		const id = await create({ status: from });
		const result = await cancelOrder(db, { id, reason: 'El cliente aplazó el evento' }, SALES);
		expect(result).toEqual({ ok: true, id });
		expect(await status(id)).toBe('CANCELLED');
	}
});

test('a cancelled order holds nothing, and nothing takes it out of CANCELLED', async () => {
	const id = await book({
		status: 'CONFIRMED',
		delivery: '2026-08-14',
		pickup: '2026-08-16',
		qty: 100
	});
	const range = { delivery_date: '2026-08-15', pickup_date: '2026-08-15' };
	expect(await chairsAvailable(range)).toBe(400);
	await cancelOrder(db, { id, reason: 'El cliente aplazó el evento' }, SALES);
	expect(await chairsAvailable(range)).toBe(500);
	for (const target of ['PICKED', 'CONFIRMED']) {
		expect(await advanceOrder(db, { id, status: target }, ADMIN)).toMatchObject({ ok: false });
	}
	expect(await status(id)).toBe('CANCELLED');
});

test('an illegal transition fails for every role, and writes nothing', async () => {
	const id = await create();
	for (const actor of [ADMIN, SALES, WAREHOUSE]) {
		expect(await advanceOrder(db, { id, status: 'DELIVERED' }, actor)).toMatchObject({ ok: false });
	}
	expect(await status(id)).toBe('CONFIRMED');
	expect(orderEvents()).toHaveLength(1);
	expect(await advanceOrder(db, { id: 99, status: 'PICKED' }, ADMIN)).toMatchObject({ ok: false });
});

test('a client pickup and return goes picked → delivered → completed', async () => {
	const atWarehouse = { ...address, time: '08:00' };
	const id = await create({
		...order1043,
		delivery_attributes: { ...atWarehouse, method: 'CLIENT_PICKUP' },
		pickup_attributes: { ...atWarehouse, method: 'CLIENT_RETURN' }
	});
	await advanceOrder(db, { id, status: 'PICKED' }, WAREHOUSE);
	const skipped = { id, status: 'OUT_FOR_DELIVERY', notes: 'Salió' };
	expect(await advanceOrder(db, skipped, DRIVER)).toMatchObject({ ok: false });
	expect(await status(id)).toBe('PICKED');
	expect(await thread(id)).toEqual([]);
	expect(await advanceOrder(db, { id, status: 'DELIVERED' }, WAREHOUSE)).toMatchObject({
		ok: true
	});
	expect(await advanceOrder(db, { id, status: 'OUT_FOR_PICKUP' }, DRIVER)).toMatchObject({
		ok: false
	});
	expect(await advanceOrder(db, { id, status: 'COMPLETED' }, WAREHOUSE)).toMatchObject({
		ok: true
	});
	expect(await status(id)).toBe('COMPLETED');
});

async function thread(id: number) {
	return (await getOrderDetail(db, id, SALES))?.notes;
}

test("DRIVER marks DELIVERED with a note: it's a nota signed by the driver, not the trip's", async () => {
	const id = await create({ status: 'OUT_FOR_DELIVERY' });
	const earlier = orderEvents().length;
	const input = { id, status: 'DELIVERED', notes: '  Recibió el celador. Cobré $20.000  ' };
	expect(await advanceOrder(db, input, DRIVER)).toEqual({ ok: true, id });
	expect(orderEvents().slice(earlier)).toEqual([
		{
			action: 'STATUS_CHANGED',
			before: { status: 'OUT_FOR_DELIVERY' },
			after: { status: 'DELIVERED' }
		}
	]);
	expect(await thread(id)).toEqual([
		expect.objectContaining({ text: 'Recibió el celador. Cobré $20.000', author: 'driver' })
	]);
	const { delivery, pickup } = await read(id);
	expect(delivery).not.toHaveProperty('notes');
	expect(pickup).not.toHaveProperty('notes');
});

test('a pickup transition adds its note as a nota; a blank note adds none', async () => {
	const id = await create({ status: 'DELIVERED' });
	await advanceOrder(db, { id, status: 'OUT_FOR_PICKUP', notes: 'Llamar antes' }, WAREHOUSE);
	await advanceOrder(db, { id, status: 'COMPLETED', notes: '   ' }, DRIVER);
	expect(await status(id)).toBe('COMPLETED');
	expect(await thread(id)).toEqual([
		expect.objectContaining({ text: 'Llamar antes', author: 'warehouse' })
	]);
});

test('SALES marks DELIVERED on an external carrier order', async () => {
	const id = await create({
		...order1043,
		delivery_attributes: {
			...address,
			method: 'EXTERNAL_CARRIER',
			time: '08:00',
			carrier_id: WILSON
		},
		status: 'OUT_FOR_DELIVERY'
	});
	expect(await advanceOrder(db, { id, status: 'DELIVERED', notes: '' }, SALES)).toEqual({
		ok: true,
		id
	});
	expect(await status(id)).toBe('DELIVERED');
});

test('two people marking the same transition: the second is illegal and writes nothing', async () => {
	const id = await create();
	expect(await advanceOrder(db, { id, status: 'PICKED', notes: 'Todo' }, WAREHOUSE)).toMatchObject({
		ok: true
	});
	const second = { id, status: 'PICKED', notes: 'Falta un mantel' };
	expect(await advanceOrder(db, second, SALES)).toMatchObject({ ok: false });
	expect(await thread(id)).toEqual([expect.objectContaining({ text: 'Todo' })]);
	expect(orderEvents()).toHaveLength(2);
});

const ANY_DELIVERY = { from: '', to: '' };

async function listIds(input: Record<string, string> = {}): Promise<number[]> {
	return (await listOrders(db, { ...ANY_DELIVERY, ...input }, SALES)).orders.map(({ id }) => id);
}

test('the list reports records even when the filters hide them, and sorts by every column', async () => {
	await createThree();
	const hidden = await listOrders(db, { from: '2001-01-01', to: '2001-01-02' }, SALES);
	expect(hidden).toMatchObject({ orders: [], hasRecords: true });
	for (const sort of ['client', 'delivery', 'method', 'total', 'balance']) {
		expect(await listIds({ sort })).toHaveLength(3);
	}
	const byClient = await listOrders(db, { ...ANY_DELIVERY, sort: 'client' }, SALES);
	const names = byClient.orders.map((each) => each.clientName);
	expect(names).toEqual(names.toSorted((left, right) => left.localeCompare(right, 'es')));
});

async function createThree(): Promise<[number, number, number]> {
	const luzMarina = await create();
	const atWarehouse = { ...order1043.delivery_attributes, method: 'CLIENT_PICKUP' };
	const jorge = await create({
		...order1043,
		client_id: JORGE,
		client_name: 'Jorge Iván Betancur',
		event_date: '2026-08-22',
		delivery_date: '2026-08-21',
		pickup_date: '2026-08-23',
		delivery_attributes: atWarehouse,
		discount_percent: 0
	});
	const september = await create({
		...order1043,
		event_date: '2026-09-05',
		delivery_date: '2026-09-04',
		pickup_date: '2026-09-06',
		transport_cost: 0
	});
	return [luzMarina, jorge, september];
}

test('the list shows every order by event date, latest first, with its summary', async () => {
	const [luzMarina, jorge, september] = await createThree();
	const page = await listOrders(db, ANY_DELIVERY, SALES);
	expect(page.orders.map(({ id }) => id)).toEqual([september, jorge, luzMarina]);
	expect(page.total).toBe(3);
	expect(page.orders[1]).toEqual({
		id: jorge,
		clientName: 'Jorge Iván Betancur',
		eventDate: '2026-08-22',
		status: 'CONFIRMED',
		hasIncident: false,
		deliveryMethod: 'CLIENT_PICKUP',
		orderTotal: 1284000,
		balanceDue: 1284000,
		receivableId: null,
		hasNotes: false,
		deliveryDate: '2026-08-21',
		deliveryTime: '14:00',
		isDeliveryTimeSet: false
	});
});

test("the balance is the total less the order's installments and refunds, not its deposit", async () => {
	const id = await create();
	await fixture.payment(id, { concept: 'INSTALLMENT', amount: '500.000' });
	await fixture.payment(id, { concept: 'SECURITY_DEPOSIT', amount: '200.000' });
	expect((await listOrders(db, ANY_DELIVERY, SALES)).orders[0].balanceDue).toBe(673600);
});

test('the filters combine, each over the order snapshot', async () => {
	const [luzMarina, jorge, september] = await createThree();
	await fixture.editContact(LUZ_MARINA, { full_name: 'Otro nombre', phone: '300 000 0000' });
	expect(await listIds({ text: '442 88' })).toEqual([september, luzMarina]);
	expect(await listIds({ text: '44' })).toEqual([]);
	expect(await listIds({ text: 'BETANCUR' })).toEqual([jorge]);
	expect(await listIds({ from: '2026-08-21', to: '2026-08-21' })).toEqual([jorge]);
	expect(await listIds({ from: '2026-08-16' })).toEqual([september, jorge]);
	expect(await listIds({ to: '2026-08-31', text: 'luz' })).toEqual([luzMarina]);
});

test("letters also find the snapshot's username, without the @ and ignoring case", async () => {
	await fixture.editContact(JORGE, { whatsapp: 'LuzMarinaR' });
	const [, jorge] = await createThree();
	await fixture.editContact(LUZ_MARINA, { whatsapp: 'LuzMarinaR' });
	expect(await listIds({ text: 'luzma' })).toEqual([jorge]);
	expect(await listIds({ text: '@LUZMA' })).toEqual([jorge]);
	expect(await listIds({ text: '@luzmarinar betancur' })).toEqual([]);
});

async function createOrdersThrough(lastId: number): Promise<void> {
	for (let id = 0; id < lastId;) {
		id = await create();
	}
}

test('a typed number finds its order, OR-ed with the phones holding it, whatever the other filters', async () => {
	await createOrdersThrough(99);
	await fixture.editContact(JORGE, { phone: '300 100 2043' });
	const [atNumber, jorge] = await createThree();
	expect([atNumber, jorge]).toEqual([100, 101]);
	expect(await listIds({ text: '100' })).toEqual([jorge, atNumber]);
	expect(await listIds({ text: '#100' })).toEqual([atNumber]);
	expect(await listIds({ text: '#101' })).toEqual([jorge]);
	expect(await listIds({ text: '101' })).toEqual([jorge]);
	expect(await listIds({ text: '#101', from: '2026-09-01', hasIncident: '1' })).toEqual([jorge]);
	expect(await listIds({ text: '101', from: '2026-09-01' })).toEqual([jorge]);
	expect(await listIds({ text: '100', from: '2026-08-20' })).toEqual([jorge, atNumber]);
	expect(await listIds({ text: '100', from: '2026-09-01' })).toEqual([atNumber]);
	expect(await listIds({ text: '#999' })).toEqual([]);
});

test('incidents only is its own filter, in SQL', async () => {
	const [luzMarina] = await createThree();
	await fixture.advanceTo(luzMarina, 'DELIVERED');
	expect(await reportLost(luzMarina)).toMatchObject({ ok: true });
	expect(await listIds({ hasIncident: '1' })).toEqual([luzMarina]);
	expect(await listIds({ hasIncident: '1' })).toHaveLength(1);
});

test('an empty or tampered value is ignored, not an error', async () => {
	await createThree();
	const page = await listOrders(
		db,
		{ entrega: 'ALL', estado: 'FOO', from: 'ayer', to: '', hasIncident: 'sí', text: '  ' },
		SALES
	);
	expect(page.orders).toHaveLength(3);
	expect(page.filters).toEqual({ page: 1 });
});

async function createFourWithAnEarlyLast(): Promise<number[]> {
	const [luzMarina, jorge, september] = await createThree();
	const early = await create({
		event_date: '2026-08-01',
		delivery_date: '2026-07-31',
		pickup_date: '2026-08-02'
	});
	return [luzMarina, jorge, september, early];
}

test('?sort=id lists by number, ascending or descending, whatever the dates', async () => {
	const [luzMarina, jorge, september, early] = await createFourWithAnEarlyLast();
	expect(await listIds({ sort: 'id', direction: 'asc' })).toEqual([
		luzMarina,
		jorge,
		september,
		early
	]);
	expect(await listIds({ sort: 'id', direction: 'desc' })).toEqual([
		early,
		september,
		jorge,
		luzMarina
	]);
	expect(await listIds({ sort: 'id' })).toEqual([luzMarina, jorge, september, early]);
});

test('?sort=date lists by event date, ties broken by number in the same direction', async () => {
	const [luzMarina, jorge, september, early] = await createFourWithAnEarlyLast();
	const twin = await create();
	expect(await listIds({ sort: 'date', direction: 'asc' })).toEqual([
		early,
		luzMarina,
		twin,
		jorge,
		september
	]);
	expect(await listIds({ sort: 'date', direction: 'desc' })).toEqual([
		september,
		jorge,
		twin,
		luzMarina,
		early
	]);
});

test('?sort=status follows the lifecycle, not the alphabet, ties by number', async () => {
	const [luzMarina, jorge, september, early] = await createFourWithAnEarlyLast();
	await fixture.advanceTo(luzMarina, 'DELIVERED');
	await fixture.advanceTo(early, 'PICKED');
	await cancelOrder(db, { id: jorge, reason: 'El cliente canceló' }, SALES);
	expect(await listIds({ sort: 'status', direction: 'asc' })).toEqual([
		september,
		early,
		luzMarina,
		jorge
	]);
	expect(await listIds({ sort: 'status', direction: 'desc' })).toEqual([
		jorge,
		luzMarina,
		early,
		september
	]);
});

test('the sort combines with the filters, and is returned with them', async () => {
	const [, jorge, september] = await createFourWithAnEarlyLast();
	const page = await listOrders(
		db,
		{ from: '2026-08-20', to: '', sort: 'id', direction: 'asc' },
		SALES
	);
	expect(page.orders.map(({ id }) => id)).toEqual([jorge, september]);
	expect(page.filters).toMatchObject({ sort: 'id', direction: 'asc' });
});

test('with no sort, or a tampered one, the list keeps its date-descending order', async () => {
	const [luzMarina, jorge, september, early] = await createFourWithAnEarlyLast();
	const latestFirst = [september, jorge, luzMarina, early];
	expect(await listIds()).toEqual(latestFirst);
	expect(await listIds({ sort: 'client_name', direction: 'asc' })).toEqual(latestFirst);
	const tampered = await listOrders(
		db,
		{ ...ANY_DELIVERY, sort: 'id; drop table orders', direction: 'up' },
		SALES
	);
	expect(tampered.orders.map(({ id }) => id)).toEqual(latestFirst);
	expect(tampered.filters).toEqual({ page: 1 });
});

test('the list is paginated in SQL, a page past the last showing the last', async () => {
	const ids = [];
	for (let i = 0; i <= PAGE_SIZE; i += 1) {
		ids.push(await create());
	}
	const first = await listOrders(db, ANY_DELIVERY, SALES);
	expect(first.orders).toHaveLength(PAGE_SIZE);
	expect(first).toMatchObject({ total: PAGE_SIZE + 1, pageCount: 2 });
	const second = await listOrders(db, { ...ANY_DELIVERY, page: '2' }, SALES);
	expect(second.orders.map(({ id }) => id)).toEqual([ids[0]]);
	expect(second.filters.page).toBe(2);
	const beyond = await listOrders(db, { ...ANY_DELIVERY, page: '9' }, SALES);
	expect(beyond.orders.map(({ id }) => id)).toEqual([ids[0]]);
	expect(beyond.filters.page).toBe(2);
	expect((await listOrders(db, { page: 'dos' }, SALES)).filters.page).toBe(1);
});

test('no order at all is one empty page', async () => {
	expect(await listOrders(db, {}, SALES)).toMatchObject({ orders: [], total: 0, pageCount: 1 });
});

test('the name search ignores accents, tildes, case and extra spaces, every word in any order', async () => {
	const [luzMarina, jorge] = await createThree();
	const renamed = { ...order1043, id: luzMarina, client_name: 'ÁNGELA MARÍA NÚÑEZ ARGÜELLO' };
	expect(await updateOrder(db, renamed, SALES)).toEqual({ ok: true, id: luzMarina });
	expect(await listIds({ text: 'ivan     betancur' })).toEqual([jorge]);
	expect(await listIds({ text: '  BETANCUR   jorge ' })).toEqual([jorge]);
	expect(await listIds({ text: 'Iván Betancur' })).toEqual([jorge]);
	expect(await listIds({ text: 'angela nunez arguello' })).toEqual([luzMarina]);
	expect(await listIds({ text: 'maría núñez' })).toEqual([luzMarina]);
	expect(await listIds({ text: 'jorge restrepo' })).toEqual([]);
	expect((await listOrders(db, { text: 'ivan     betancur' }, SALES)).filters.text).toBe(
		'ivan betancur'
	);
});

test("Desde and Hasta are the delivery date, this week's in Bogotá when absent, no bound when empty", async () => {
	vi.useFakeTimers({ toFake: ['Date'] });
	onTestFinished(() => {
		vi.useRealTimers();
	});
	vi.setSystemTime(new Date('2026-08-13T01:00:00Z'));
	const deliveringOn = (delivery: string, event: string) =>
		create({ ...order1043, delivery_date: delivery, pickup_date: event, event_date: event });
	const monday = await deliveringOn('2026-08-10', '2026-08-18');
	const sunday = await deliveringOn('2026-08-16', '2026-08-17');
	const nextMonday = await deliveringOn('2026-08-17', '2026-08-18');
	const lastSunday = await deliveringOn('2026-08-09', '2026-08-10');
	const defaulted = await listOrders(db, {}, SALES);
	expect(defaulted.orders.map(({ id }) => id)).toEqual([monday, sunday]);
	expect(defaulted.filters).toMatchObject({ from: '2026-08-10', to: '2026-08-16' });
	expect(await listIds({ from: '2026-08-17', to: '2026-08-17' })).toEqual([nextMonday]);
	expect(await listIds({ from: '', to: '2026-08-09' })).toEqual([lastSunday]);
	expect(await listIds({ from: '2026-08-16', to: '' })).toEqual([nextMonday, sunday]);
	expect(await listIds()).toHaveLength(4);
});

test('old links and remembered cookies with entrega or estado are ignored', async () => {
	const [luzMarina, jorge, september] = await createThree();
	await fixture.advanceTo(luzMarina, 'PICKED');
	expect(
		await listIds({ entrega: 'TODAY', estado: 'PICKED', delivery: 'TODAY', status: 'PICKED' })
	).toEqual([september, jorge, luzMarina]);
});

test('WAREHOUSE and DRIVER get a 403 on the list', async () => {
	for (const actor of [WAREHOUSE, DRIVER]) {
		await expect(listOrders(db, {}, actor)).rejects.toSatisfy((thrown) => isHttpError(thrown, 403));
	}
});

type Payment = { concept: string; amount: string; date?: string };

async function pay(orderId: number, payments: Payment[]): Promise<number[]> {
	const ids = [];
	for (const { concept, amount, date } of payments) {
		const id = await fixture.payment(orderId, {
			concept,
			amount,
			payment_method: 'TRANSFER',
			bank_account: 'Bancolombia ahorros 052-334198-07',
			movement_date: date ?? '2026-08-01'
		});
		ids.push(id);
	}
	return ids;
}

async function detail(id: number) {
	const found = await getOrderDetail(db, String(id), SALES);
	if (null === found) {
		throw new Error(`Order ${id} not found`);
	}
	return found;
}

async function money(id: number): Promise<Partial<Record<MoneyRowKind, number | null>>> {
	return Object.fromEntries((await detail(id)).money.rows.map((row) => [row.kind, row.amount]));
}

test('two installments and a refund: what was paid, and the balance left', async () => {
	const id = await create();
	await pay(id, [
		{ concept: 'INSTALLMENT', amount: '500.000' },
		{ concept: 'INSTALLMENT', amount: '300.000' },
		{ concept: 'INSTALLMENT_REFUND', amount: '100.000' }
	]);
	expect(await money(id)).toMatchObject({ paid: 700000, balance: 473600, depositReceived: 0 });
});

test('an installment offset from Caja counts as a negative one', async () => {
	const id = await create();
	await pay(id, [{ concept: 'INSTALLMENT', amount: '500.000' }]);
	const [original] = (await detail(id)).payments;
	const offset = {
		reverses_id: String(original.id),
		payment_method: 'CASH',
		movement_date: '2026-08-01'
	};
	expect(await recordOffset(db, offset, MANAGER)).toMatchObject({ ok: true });
	expect(await money(id)).toMatchObject({ paid: 0, balance: 1173600 });
});

test('a deposit and its partial refund are held apart, never lowering the balance', async () => {
	const id = await create();
	await pay(id, [
		{ concept: 'SECURITY_DEPOSIT', amount: '200.000' },
		{ concept: 'DEPOSIT_REFUND', amount: '150.000' }
	]);
	expect(await money(id)).toMatchObject({
		total: 1173600,
		paid: 0,
		balance: 1173600,
		depositAgreed: 200000,
		depositReceived: 50000
	});
});

test('a carrier payment changes neither the balance nor the total', async () => {
	const delivery = {
		...order1043.delivery_attributes,
		method: 'EXTERNAL_CARRIER',
		carrier_id: WILSON
	};
	const id = await create({ ...order1043, delivery_attributes: delivery });
	await pay(id, [{ concept: 'CARRIER_PAYMENT', amount: '120.000' }]);
	expect(await money(id)).toMatchObject({ total: 1173600, paid: 0, balance: 1173600 });
});

test("an overpaid order's balance comes back negative: the client's credit", async () => {
	const id = await create();
	await pay(id, [{ concept: 'INSTALLMENT', amount: '1.200.000' }]);
	expect((await money(id)).balance).toBe(-26400);
});

test('the detail lists the order movements oldest first, and says who cancelled it and why', async () => {
	const id = await create();
	const [deposit, installment] = await pay(id, [
		{ concept: 'SECURITY_DEPOSIT', amount: '200.000', date: '2026-08-10' },
		{ concept: 'INSTALLMENT', amount: '500.000', date: '2026-08-02' }
	]);
	const other = await create();
	await pay(other, [{ concept: 'INSTALLMENT', amount: '1.000' }]);
	const order = await detail(id);
	expect(order.payments).toEqual([
		{
			id: installment,
			movementDate: '2026-08-02',
			concept: 'INSTALLMENT',
			amount: 500000,
			method: 'TRANSFER',
			otherMethod: null,
			payee: 'Luz Marina Restrepo',
			receiptNumber: 2,
			description: null,
			pairedReceiptNumber: null
		},
		{
			id: deposit,
			movementDate: '2026-08-10',
			concept: 'SECURITY_DEPOSIT',
			amount: 200000,
			method: 'TRANSFER',
			otherMethod: null,
			payee: 'Luz Marina Restrepo',
			receiptNumber: 1,
			description: null,
			pairedReceiptNumber: null
		}
	]);
	expect(order.cancellation).toBeNull();
	await cancelOrder(db, { id, reason: 'El cliente aplazó el evento' }, SALES);
	expect((await detail(id)).cancellation).toMatchObject({
		cancelledBy: 'sales',
		reason: 'El cliente aplazó el evento'
	});
});

test('an unknown or malformed id has no detail; WAREHOUSE and DRIVER read it, for Despachos', async () => {
	const id = await create();
	expect(await getOrderDetail(db, '99', SALES)).toBeNull();
	expect(await getOrderDetail(db, 'abc', SALES)).toBeNull();
	for (const actor of [WAREHOUSE, DRIVER]) {
		expect((await getOrderDetail(db, id, actor))?.orderTotal).toBeGreaterThan(0);
	}
});

test("the order's name is the one typed: it may say more than the contact, which stays as it is", async () => {
	const id = await create({ ...order1043, client_name: 'Luz Marina Restrepo — boda Gil' });
	expect((await read(id)).client).toEqual({
		name: 'Luz Marina Restrepo — boda Gil',
		phone: '573104428890',
		whatsapp: null
	});
	expect((await getContact(db, LUZ_MARINA, SALES))?.fullName).toBe('Luz Marina Restrepo');
});

function contactsNamed(fullName: string) {
	return database
		.prepare('select count(*) as count from contacts where full_name = ?')
		.get(fullName)?.count;
}

function contactsByPhone(phone: string) {
	return database
		.prepare('select id, full_name, document_id, labels, attributes from contacts where phone = ?')
		.all(phone);
}

test('«Cliente nuevo» makes the contact and the order in one batch, linked by its document', async () => {
	const fresh = {
		...order1043,
		client_id: null,
		client_name: 'Gloria Patricia Henao',
		client_phone: '315 220 7781'
	};
	const id = await create(fresh);
	const contact = contactsByPhone('573152207781').at(-1)!;
	expect(contact).toMatchObject({
		full_name: 'Gloria Patricia Henao',
		labels: '[]',
		attributes: '{}'
	});
	expect(String(contact.document_id)).toMatch(/^@[0-9A-HJKMNP-TV-Z]{8}$/);
	expect(await read(id)).toMatchObject({
		clientId: contact.id,
		client: { name: 'Gloria Patricia Henao', phone: '573152207781' }
	});
	const created = database
		.prepare("select entity_type, entity_id from events where action = 'CREATED' order by id")
		.all();
	expect(created.slice(-2)).toEqual([
		{ entity_type: 'CONTACT', entity_id: contact.id },
		{ entity_type: 'ORDER', entity_id: id }
	]);
});

test('«Cliente nuevo» capitalizes the name, and the order freezes the capitalized one', async () => {
	const fresh = { ...order1043, client_id: null, client_name: 'luz marina restrepo' };
	const id = await create({ ...fresh, client_phone: '315 220 7781' });
	const [contact] = contactsByPhone('573152207781');
	expect(contact.full_name).toBe('Luz Marina Restrepo');
	expect((await read(id)).client.name).toBe('Luz Marina Restrepo');
});

test('one refusal at a time: the client first, then the carrier, then the lines', async () => {
	const badClient = { client_id: 999 };
	const badCarrier = {
		delivery_attributes: {
			...order1043.delivery_attributes,
			method: 'EXTERNAL_CARRIER',
			carrier_id: JORGE
		}
	};
	const badLines = {
		discount_percent: 0,
		order_items: [{ product_id: INACTIVE_TABLECLOTH, qty: 1, unit_price: 0 }]
	};
	const errorsOf = async (fields: object) => {
		const result = await updateOrder(db, { ...order1043, id, ...fields }, SALES);
		return result.ok ? null : Object.keys(result.errors);
	};
	const id = await create();
	expect(await errorsOf({ ...badClient, ...badCarrier, ...badLines })).toEqual(['client_id']);
	expect(await errorsOf({ ...badCarrier, ...badLines })).toEqual([
		'delivery_attributes.carrier_id'
	]);
	expect(await errorsOf(badLines)).toEqual(['order_items.0.product_id']);
});

test('«Cliente nuevo» needs a typed phone that normalizes, and writes nothing otherwise', async () => {
	const fresh = { ...order1043, client_id: null, client_name: 'Gloria', client_phone: '12' };
	const result = await convert(fresh);
	expect(result).toMatchObject({ ok: false, errors: { client_phone: expect.any(String) } });
	expect(contactsNamed('Gloria')).toBe(0);
	expect(database.prepare('select count(*) as count from orders').get()).toEqual({ count: 0 });
});

test('«Cliente nuevo» saves the typed phone and username on the contact, in the same batch', async () => {
	const fresh = {
		...order1043,
		client_id: null,
		client_name: 'Gloria Patricia Henao',
		client_phone: '315 220 7781',
		client_whatsapp: ' @GloriaH '
	};
	const id = await create(fresh);
	const contact = database
		.prepare("select id, phone, whatsapp from contacts where full_name = 'Gloria Patricia Henao'")
		.all()
		.at(-1);
	expect(contact).toMatchObject({ phone: '573152207781', whatsapp: 'GloriaH' });
	expect(await read(id)).toMatchObject({
		clientId: contact?.id,
		client: { name: 'Gloria Patricia Henao', phone: '573152207781', whatsapp: 'GloriaH' }
	});
});

test('«Cliente nuevo» saves with only a username, or with neither', async () => {
	const onlyUsername = await create({
		...order1043,
		client_id: null,
		client_name: 'Mayra Castaño',
		client_phone: '',
		client_whatsapp: 'wa.me/MayC47'
	});
	expect((await read(onlyUsername)).client).toEqual({
		name: 'Mayra Castaño',
		phone: null,
		whatsapp: 'MayC47'
	});
	const neither = await create({
		...order1043,
		client_id: null,
		client_name: 'Andrés Gil',
		client_phone: undefined
	});
	expect((await read(neither)).client).toEqual({ name: 'Andrés Gil', phone: null, whatsapp: null });
	const saved = [
		await getContact(db, (await read(onlyUsername)).clientId, SALES),
		await getContact(db, (await read(neither)).clientId, SALES)
	];
	expect(saved).toMatchObject([
		{ fullName: 'Mayra Castaño', phone: null, whatsapp: 'MayC47' },
		{ fullName: 'Andrés Gil', phone: null, whatsapp: null }
	]);
});

test("«Cliente nuevo» refuses a username that isn't one, and writes nothing", async () => {
	const fresh = { ...order1043, client_id: null, client_name: 'Gloria', client_whatsapp: 'may-c' };
	const result = await convert(fresh);
	expect(result).toMatchObject({
		ok: false,
		errors: { client_whatsapp: 'Escriba el usuario como aparece en WhatsApp, por ejemplo @mayc47.' }
	});
	expect(contactsNamed('Gloria')).toBe(0);
});

test("picking a contact freezes its phone and username, not the typed ones, and later edits don't reach the order", async () => {
	await fixture.editContact(LUZ_MARINA, { whatsapp: 'LuzMarinaR' });
	const typed = { ...order1043, client_phone: '300 000 0000', client_whatsapp: '@otro_usuario' };
	const id = await create(typed);
	expect((await read(id)).client).toEqual({
		name: 'Luz Marina Restrepo',
		phone: '573104428890',
		whatsapp: 'LuzMarinaR'
	});
	await fixture.editContact(LUZ_MARINA, { phone: '', whatsapp: 'LuzMa' });
	expect((await read(id)).client).toMatchObject({ phone: '573104428890', whatsapp: 'LuzMarinaR' });
	expect(await updateOrder(db, { ...typed, id, client_whatsapp: '' }, SALES)).toEqual({
		ok: true,
		id
	});
	expect((await read(id)).client).toMatchObject({ phone: '573104428890', whatsapp: 'LuzMarinaR' });
});

test("the snapshots' Zod schemas require both the phone and the username, each a string or null", () => {
	const client = { name: 'Luz Marina Restrepo', phone: null, whatsapp: 'LuzMarinaR' };
	expect(clientAttributesSchema.safeParse(client).success).toBe(true);
	expect(clientAttributesSchema.safeParse({ name: 'Luz', phone: '573104428890' }).success).toBe(
		false
	);
	expect(clientAttributesSchema.safeParse({ name: 'Luz', whatsapp: null }).success).toBe(false);
	const trip = {
		method: 'EXTERNAL_CARRIER',
		time: null,
		address_1: 'Calle 10',
		address_2: null
	};
	const carrier = { id: 2, name: 'Wilson Muñoz', phone: null, whatsapp: 'WilsonMudanzas' };
	expect(deliveryAttributesSchema.safeParse({ ...trip, carrier }).success).toBe(true);
	const noUsername = { id: 2, name: 'Wilson Muñoz', phone: null };
	expect(deliveryAttributesSchema.safeParse({ ...trip, carrier: noUsername }).success).toBe(false);
	const noPhone = { id: 2, name: 'Wilson Muñoz', whatsapp: 'WilsonMudanzas' };
	expect(deliveryAttributesSchema.safeParse({ ...trip, carrier: noPhone }).success).toBe(false);
});

test("picking an external carrier freezes his username with his phone, null when he hasn't one", async () => {
	const carrierId = await fixture.contact({
		full_name: 'Wilson Mudanzas',
		phone: '',
		whatsapp: 'WilsonMudanzas',
		labels: ['TRANSPORTER']
	});
	const delivery = { ...order1043.delivery_attributes, method: 'EXTERNAL_CARRIER' };
	const pickup = { ...order1043.pickup_attributes, method: 'EXTERNAL_CARRIER' };
	const id = await create({
		...order1043,
		delivery_attributes: { ...delivery, carrier_id: carrierId },
		pickup_attributes: { ...pickup, carrier_id: WILSON }
	});
	const order = await read(id);
	expect(order.delivery.carrier).toEqual({
		id: carrierId,
		name: 'Wilson Mudanzas',
		phone: null,
		whatsapp: 'WilsonMudanzas'
	});
	expect(order.pickup.carrier).toMatchObject({ phone: '573119085512', whatsapp: null });
});

test('«Cliente nuevo» on an edit makes the contact and moves the order to it', async () => {
	const id = await create();
	const fresh = {
		client_id: null,
		client_name: 'Gloria Patricia Henao',
		client_phone: '315 220 7781'
	};
	expect(await updateOrder(db, { ...order1043, id, ...fresh }, SALES)).toEqual({ ok: true, id });
	const [contact] = contactsByPhone('573152207781');
	expect(await read(id)).toMatchObject({
		clientId: contact.id,
		client: { name: 'Gloria Patricia Henao' }
	});
	expect(await getContact(db, LUZ_MARINA, SALES)).toMatchObject({
		fullName: 'Luz Marina Restrepo',
		phone: '573104428890'
	});
});

test('with no product list, availability covers the whole catalog', async () => {
	await book({ status: 'CONFIRMED', delivery: '2026-08-14', pickup: '2026-08-16', qty: 100 });
	const range = { delivery_date: '2026-08-15', pickup_date: '2026-08-15' };
	expect(await getAvailability(db, range, SALES)).toEqual([
		{ productId: CHAIRS, available: 400 },
		{ productId: TABLES, available: 500 },
		{ productId: GLASSES, available: 500 },
		{ productId: INACTIVE_TABLECLOTH, available: 500 }
	]);
});

test("the form's live check brings the catalog's availability and the warnings, or nothing for half-typed dates", async () => {
	await create();
	const schedule = await checkOrderSchedule(db, { ...trips, pickup_date: '2026-08-17' }, SALES);
	expect(schedule?.availability).toHaveLength(4);
	expect(schedule?.warnings.holidays).toEqual([{ trip: 'PICKUP', ...ASSUMPTION }]);
	expect(await checkOrderSchedule(db, { ...trips, pickup_date: '2026-08' }, SALES)).toBeNull();
	expect(await checkOrderSchedule(db, { ...trips, pickup_date: '2026-08-01' }, SALES)).toBeNull();
});

const MODE_OF_CONCEPT: Record<string, string> = {
	INSTALLMENT: 'INSTALLMENT',
	SECURITY_DEPOSIT: 'SECURITY_DEPOSIT',
	DEPOSIT_REFUND: 'REFUND',
	DAMAGE_CHARGE: 'CHARGE_INCIDENT'
};

function recordOrderPayment(
	database: D1Database,
	{ order_id: orderId, ...fields }: Record<string, string>,
	actor: Actor | null
) {
	const mode = fields.mode ?? MODE_OF_CONCEPT[fields.concept] ?? 'OTHER';
	return recordPaymentIn(database, { ...fields, pedido: orderId, mode }, actor);
}

function otherConcepts(order: Awaited<ReturnType<typeof detail>>, actor: Actor): string[] {
	const offer = paymentOffer(actor, orderPaymentTarget(order));
	return offer.ok ? [...(offer.modes.find(({ mode }) => 'OTHER' === mode)?.concepts ?? [])] : [];
}

function typedPayment(orderId: number, fields: Record<string, string> = {}) {
	return {
		order_id: String(orderId),
		concept: 'INSTALLMENT',
		payment_method: 'CASH',
		amount: '$300.000',
		movement_date: '2026-08-01',
		notes: '',
		...fields
	};
}

async function recordPayment(orderId: number, fields: Record<string, string>, actor = MANAGER) {
	const typed = typedPayment(orderId, fields);
	const isInflow = ['INSTALLMENT', 'SECURITY_DEPOSIT'].includes(typed.concept);
	const result = isInflow
		? await recordLinkedMovement(
				db,
				{
					form: typed,
					concept: typed.concept as CashConcept,
					entityType: 'ORDER',
					entityId: orderId,
					payee: (await detail(orderId)).client.name
				},
				actor
			)
		: await recordOrderPayment(db, typed, actor);
	if (!result.ok) {
		throw new Error(JSON.stringify(result));
	}
	return { ...database.prepare('select * from cash_movements where id = ?').get(result.id) };
}

function withCarriers(deliveryCarrier: number | null, pickupCarrier: number | null) {
	const trip = (method: string, carrier: number | null) =>
		null === carrier ? { method } : { method: 'EXTERNAL_CARRIER', carrier_id: carrier };
	return {
		...order1043,
		delivery_attributes: {
			...order1043.delivery_attributes,
			...trip('COMPANY_DELIVERY', deliveryCarrier)
		},
		pickup_attributes: { ...order1043.pickup_attributes, ...trip('COMPANY_PICKUP', pickupCarrier) }
	};
}

test("an order payment is linked to its order, signed by its concept, its payee the client's name", async () => {
	const id = await create();
	const installment = await recordPayment(id, { payee: 'Otro nombre' }, SALES);
	expect(installment).toMatchObject({
		concept: 'INSTALLMENT',
		amount: 300000,
		entity_type: 'ORDER',
		entity_id: id,
		payee: 'Luz Marina Restrepo',
		created_by: 'sales'
	});
	const refund = await recordPayment(id, { concept: 'INSTALLMENT_REFUND', amount: '50.000' });
	expect(refund).toMatchObject({ amount: -50000, payee: 'Luz Marina Restrepo' });
	const event = database
		.prepare("select action, entity_id from events where entity_type = 'CASH_MOVEMENT'")
		.all();
	expect(event).toEqual([
		{ action: 'CREATED', entity_id: installment.id },
		{ action: 'CREATED', entity_id: refund.id }
	]);
	expect(await money(id)).toMatchObject({ paid: 250000, balance: 923600 });
});

test('a payment on an order that does not exist is rejected, and writes nothing', async () => {
	const result = await recordOrderPayment(db, typedPayment(99), MANAGER);
	expect(result).toMatchObject({ ok: false, message: 'Ese pedido no existe.' });
	expect(database.prepare('select count(*) as count from cash_movements').get()).toEqual({
		count: 0
	});
});

test('a payment needs its «Fecha», never after today in Bogotá, for the office and the driver', async () => {
	vi.useFakeTimers({ toFake: ['Date'] });
	onTestFinished(() => {
		vi.useRealTimers();
	});
	vi.setSystemTime(new Date('2026-08-08T03:00:00Z'));
	const id = await create({ status: 'OUT_FOR_DELIVERY' });
	for (const actor of [SALES, DRIVER]) {
		const fields = { mode: 'INSTALLMENT', amount: '$100.000' };
		expect(
			await recordOrderPayment(db, typedPayment(id, { ...fields, movement_date: '' }), actor)
		).toMatchObject({ ok: false, errors: { movement_date: 'Escribe la fecha' } });
		expect(
			await recordOrderPayment(
				db,
				typedPayment(id, { ...fields, movement_date: '2026-08-08' }),
				actor
			)
		).toMatchObject({ ok: false, errors: { movement_date: 'La fecha no puede ser futura' } });
	}
	expect(database.prepare('select count(*) as count from cash_movements').get()).toEqual({
		count: 0
	});
	expect(await recordPayment(id, { movement_date: '2026-08-07' })).toMatchObject({
		movement_date: '2026-08-07'
	});
});

test('a billed order refuses every concept, refunds included', async () => {
	const id = await create();
	const receivableId = await bill(id);
	for (const concept of ['INSTALLMENT', 'INSTALLMENT_REFUND']) {
		expect(await recordOrderPayment(db, typedPayment(id, { concept }), MANAGER)).toEqual({
			ok: false,
			message: `El pago va en la cuenta de cobro Nº ${receivableId}.`,
			errors: {}
		});
	}
});

test('SALES records money in and the deposit back only; WAREHOUSE records nothing: a 403', async () => {
	const id = await create(withCarriers(WILSON, null));
	await cancelOrder(db, { id, reason: 'El cliente aplazó el evento' }, SALES);
	const offered = otherConcepts(await detail(id), SALES);
	for (const concept of ['INSTALLMENT_REFUND', 'CARRIER_PAYMENT', 'CANCELLATION_FEE'] as const) {
		expect(offered).not.toContain(concept);
		await expect(recordOrderPayment(db, typedPayment(id, { concept }), SALES)).rejects.toSatisfy(
			(thrown) => isHttpError(thrown, 403)
		);
	}
	await expect(recordOrderPayment(db, typedPayment(id), WAREHOUSE)).rejects.toSatisfy((thrown) =>
		isHttpError(thrown, 403)
	);
	await recordPayment(id, { concept: 'SECURITY_DEPOSIT' }, SALES);
	await recordPayment(id, { concept: 'DEPOSIT_REFUND' }, SALES);
});

test('a carrier payment needs an order with a carrier, and goes to its name, editable', async () => {
	const without = await create();
	const refused = await recordOrderPayment(
		db,
		typedPayment(without, { concept: 'CARRIER_PAYMENT' }),
		MANAGER
	);
	expect(refused).toMatchObject({ ok: false, message: 'Este pedido no tiene transportador.' });
	const id = await create(withCarriers(null, WILSON));
	const paid = await recordPayment(id, { concept: 'CARRIER_PAYMENT', amount: '60.000' });
	expect(paid).toMatchObject({ amount: -60000, payee: 'Wilson Muñoz' });
	const edited = await recordPayment(id, { concept: 'CARRIER_PAYMENT', payee: 'Wilson M.' });
	expect(edited.payee).toBe('Wilson M.');
	expect(await money(id)).toMatchObject({ paid: 0, balance: 1173600 });
});

test('with two different carriers, the carrier payment says which one it pays', async () => {
	const id = await create(withCarriers(ABURRA, WILSON));
	const unpicked = await recordOrderPayment(
		db,
		typedPayment(id, { concept: 'CARRIER_PAYMENT' }),
		MANAGER
	);
	expect(unpicked).toMatchObject({ ok: false, errors: { trip: 'Escoge a cuál transportador' } });
	const paid = await recordPayment(id, { concept: 'CARRIER_PAYMENT', trip: 'DELIVERY' });
	expect(paid.payee).toBe('Transportes Aburrá');
	const same = await create(withCarriers(WILSON, WILSON));
	expect((await recordPayment(same, { concept: 'CARRIER_PAYMENT' })).payee).toBe('Wilson Muñoz');
});

test('payments are recorded on a cancelled order too', async () => {
	const id = await create();
	await cancelOrder(db, { id, reason: 'El cliente aplazó el evento' }, SALES);
	await recordPayment(id, { concept: 'INSTALLMENT_REFUND' });
	expect((await money(id)).paid).toBe(-300000);
});

test('a transfer out needs the account, a copy the contact or order never change', async () => {
	const id = await create();
	const transfer = { concept: 'INSTALLMENT_REFUND', payment_method: 'TRANSFER' };
	const missing = await recordOrderPayment(db, typedPayment(id, transfer), MANAGER);
	expect(missing).toMatchObject({
		ok: false,
		errors: { bank_account: 'Escribe la cuenta de destino' }
	});
	const account = 'Bancolombia ahorros 052-334198-07';
	const refund = await recordPayment(id, { ...transfer, bank_account: account });
	await fixture.editContact(LUZ_MARINA, { bank_account: 'Otra cuenta', full_name: 'Otra' });
	const edited = { ...order1043, client_id: JORGE, client_name: 'Jorge Iván Betancur' };
	expect(await updateOrder(db, { ...edited, id }, SALES)).toMatchObject({ ok: true });
	const stored = database.prepare('select payee, attributes from cash_movements').get();
	expect(stored).toEqual({
		payee: refund.payee,
		attributes: JSON.stringify({ bank_account: account })
	});
	const bank = { bank_account: 'Davivienda' };
	const inflow = await recordPayment(id, { payment_method: 'TRANSFER', ...bank });
	expect(inflow.attributes).toBe(JSON.stringify(bank));
});

test('a deposit goes back by transfer with no account; any other transfer out still needs one', async () => {
	const id = await create(withCarriers(WILSON, null));
	await recordPayment(id, { concept: 'SECURITY_DEPOSIT', amount: '200.000' }, SALES);
	const transfer = { payment_method: 'TRANSFER', bank_account: '', amount: '50.000' };
	const refund = await recordPayment(id, { ...transfer, concept: 'DEPOSIT_REFUND' }, SALES);
	expect(refund).toMatchObject({ amount: -50000, payment_method: 'TRANSFER', attributes: '{}' });
	for (const concept of ['INSTALLMENT_REFUND', 'CARRIER_PAYMENT']) {
		expect(
			await recordOrderPayment(db, typedPayment(id, { ...transfer, concept }), MANAGER)
		).toMatchObject({ ok: false, errors: { bank_account: 'Escribe la cuenta de destino' } });
	}
});

test('a paid order takes no more «Pago»: its deposit and refunds stay, and a refund reopens it', async () => {
	const id = await create();
	await recordPayment(id, { amount: '1.173.600' }, SALES);
	const again = await recordOrderPayment(db, typedPayment(id), SALES);
	expect(again).toMatchObject({ ok: false, message: 'Este pedido ya está pagado.' });
	await recordPayment(id, { concept: 'SECURITY_DEPOSIT' }, SALES);
	await recordPayment(id, { concept: 'INSTALLMENT_REFUND', amount: '10.000' });
	const reopened = typedPayment(id, { amount: '10.000' });
	expect(await recordOrderPayment(db, reopened, SALES)).toMatchObject({ ok: true });
});

test.each(['INSTALLMENT', 'SECURITY_DEPOSIT', 'INSTALLMENT_REFUND'])(
	'a %s never changes the status',
	async (concept) => {
		const id = await create();
		await recordPayment(id, { concept, amount: '10.000' });
		expect(await detail(id)).toMatchObject({ status: 'CONFIRMED' });
		const cancelled = await create();
		await cancelOrder(db, { id: cancelled, reason: 'Cambió de fecha' }, SALES);
		await recordPayment(cancelled, { concept, amount: '10.000' });
		expect(await detail(cancelled)).toMatchObject({ status: 'CANCELLED' });
		const changes = database
			.prepare("select count(*) as count from events where action = 'STATUS_CHANGED'")
			.get();
		expect(changes).toEqual({ count: 0 });
	}
);

test('Sales gives the deposit back from the office in parts, by transfer or in cash, never more than held', async () => {
	const id = await create();
	await recordPayment(id, { concept: 'SECURITY_DEPOSIT', amount: '200.000' }, SALES);
	const transfer = { concept: 'DEPOSIT_REFUND', payment_method: 'TRANSFER', amount: '120.000' };
	expect(await recordPayment(id, transfer, SALES)).toMatchObject({
		amount: -120000,
		created_by: 'sales'
	});
	expect(await money(id)).toMatchObject({ depositReceived: 80000 });
	await recordPayment(id, { concept: 'DEPOSIT_REFUND', amount: '80.000' }, SALES);
	expect(await money(id)).toMatchObject({ depositReceived: 0 });
	const third = await recordOrderPayment(
		db,
		typedPayment(id, { concept: 'DEPOSIT_REFUND', amount: '1' }),
		SALES
	);
	expect(third).toMatchObject({ ok: false, message: 'No hay depósito por devolver.' });
});

test('a deposit return over the deposit held is refused for every role, office and road', async () => {
	const id = await create({ status: 'OUT_FOR_PICKUP' });
	await recordPayment(id, { concept: 'SECURITY_DEPOSIT', amount: '200.000' }, SALES);
	const over = typedPayment(id, { concept: 'DEPOSIT_REFUND', amount: '200.001' });
	for (const actor of [ADMIN, MANAGER, SALES, DRIVER]) {
		expect(await recordOrderPayment(db, over, actor)).toMatchObject({
			ok: false,
			errors: { amount: 'Devuelve más del depósito recibido ($200.000).' }
		});
	}
	expect((await detail(id)).depositHeld).toBe(200000);
});

function reportLost(orderId: number) {
	const items = [{ product_id: CHAIRS, qty: 2, outcome: 'LOST' }];
	const input = { order_id: String(orderId), incident_description: 'Se perdieron', items };
	return saveIncident(db, input, DRIVER);
}

async function bill(orderId: number): Promise<number> {
	const issued = await issueReceivable(db, { orders: [orderId], payment_terms: 'Contado' }, SALES);
	if (!issued.ok) {
		throw new Error(issued.message);
	}
	return issued.id;
}

test('with an active incident, the driver keeps part of the deposit and gives back the rest', async () => {
	const id = await create({ status: 'OUT_FOR_PICKUP' });
	await recordPayment(id, { concept: 'SECURITY_DEPOSIT', amount: '200.000' }, SALES);
	expect(await reportLost(id)).toMatchObject({ ok: true });
	const charge = await recordOrderPayment(
		db,
		typedPayment(id, damage('DEPOSIT', '120.000')),
		DRIVER
	);
	expect(charge).toMatchObject({ ok: true });
	expect((await detail(id)).depositHeld).toBe(80000);
	const rest = await recordOrderPayment(
		db,
		typedPayment(id, { concept: 'DEPOSIT_REFUND', amount: '80.000', payment_method: 'CASH' }),
		DRIVER
	);
	expect(rest).toMatchObject({ ok: true });
	expect((await detail(id)).depositHeld).toBe(0);
});

test('the driver records «Pago» and the deposit on the road, in cash or by transfer, as its author', async () => {
	const id = await create({ status: 'OUT_FOR_DELIVERY' });
	const installment = await recordPayment(id, { mode: 'INSTALLMENT', amount: '673.600' }, DRIVER);
	expect(installment).toMatchObject({
		concept: 'INSTALLMENT',
		amount: 673600,
		payment_method: 'CASH',
		entity_id: id,
		payee: 'Luz Marina Restrepo',
		created_by: 'driver'
	});
	await fixture.advanceTo(id, 'DELIVERED');
	const transfer = { mode: 'INSTALLMENT', payment_method: 'TRANSFER', amount: '500.000' };
	expect(await recordPayment(id, transfer, DRIVER)).toMatchObject({ created_by: 'driver' });
	const deposit = { concept: 'SECURITY_DEPOSIT', amount: '200.000' };
	expect(await recordPayment(id, deposit, DRIVER)).toMatchObject({ created_by: 'driver' });
	await fixture.advanceTo(id, 'OUT_FOR_PICKUP');
	expect(await money(id)).toMatchObject({ paid: 1173600, balance: 0, depositReceived: 200000 });
});

test("a payment's «Nota» is its movement's first nota, office or road; a blank one adds none", async () => {
	const id = await create({ status: 'OUT_FOR_DELIVERY' });
	const office = await recordPayment(
		id,
		{ amount: '100.000', notes: '  Abono en oficina ' },
		SALES
	);
	const collect = { mode: 'INSTALLMENT', amount: '100.000' };
	const road = await recordPayment(id, { ...collect, notes: 'Pagó al recibir' }, DRIVER);
	const blank = await recordPayment(id, { ...collect, notes: '   ' }, DRIVER);
	const notesOf = async (movementId: unknown) =>
		(await getMovement(db, Number(movementId), MANAGER))?.notes;
	expect(await notesOf(office.id)).toEqual([
		expect.objectContaining({ text: 'Abono en oficina', author: 'sales' })
	]);
	expect(await notesOf(road.id)).toEqual([
		expect.objectContaining({ text: 'Pagó al recibir', author: 'driver' })
	]);
	expect(await notesOf(blank.id)).toEqual([]);
	expect(await thread(id)).toEqual([]);
});

async function cancelledWithMoney(): Promise<number> {
	const id = await create({ ...order1043, transport_cost: 500000 });
	await recordPayment(id, { amount: '800.000' }, SALES);
	await recordPayment(id, { concept: 'SECURITY_DEPOSIT', amount: '300.000' }, SALES);
	await cancelOrder(db, { id, reason: 'El camión llegó tarde' }, SALES);
	return id;
}

function movementsOf(id: number) {
	return database
		.prepare(
			"select concept, amount, movement_date, payee, reverses_id from cash_movements where entity_type = 'ORDER' and entity_id = ? order by id"
		)
		.all(id);
}

const fee = (source: string, amount: string) => ({
	concept: 'CANCELLATION_FEE',
	fee_source: source,
	amount
});

test('owed to the client: payments net of refunds plus the deposit held; a fee from payments lowers it', async () => {
	const id = await cancelledWithMoney();
	expect(await money(id)).toMatchObject({ total: 1493600, paid: 800000, owedToClient: 1100000 });
	await recordPayment(id, fee('INSTALLMENTS', '150.000'));
	expect((await money(id)).owedToClient).toBe(950000);
	await recordPayment(id, { concept: 'INSTALLMENT_REFUND', amount: '650.000' });
	await recordPayment(id, { concept: 'DEPOSIT_REFUND', amount: '300.000' });
	expect((await money(id)).owedToClient).toBe(0);
});

test('«Retener de los pagos» and «Retener del depósito» write a pair that nets to 0, same date', async () => {
	const id = await cancelledWithMoney();
	await recordPayment(id, fee('INSTALLMENTS', '150.000'));
	await recordPayment(id, fee('DEPOSIT', '100.000'));
	const pairs = movementsOf(id).slice(2);
	expect(pairs).toEqual([
		expect.objectContaining({ concept: 'INSTALLMENT_REFUND', amount: -150000 }),
		expect.objectContaining({ concept: 'CANCELLATION_FEE', amount: 150000 }),
		expect.objectContaining({ concept: 'DEPOSIT_REFUND', amount: -100000 }),
		expect.objectContaining({ concept: 'CANCELLATION_FEE', amount: 100000 })
	]);
	expect(pairs.reduce((sum, each) => sum + Number(each.amount), 0)).toBe(0);
	expect(new Set(pairs.map((each) => each.movement_date))).toEqual(new Set(['2026-08-01']));
	expect((await detail(id)).depositHeld).toBe(200000);
});

test('«Dinero nuevo» writes the fee alone, from the client', async () => {
	const id = await cancelledWithMoney();
	const written = await recordPayment(id, fee('NEW', '80.000'));
	expect(written).toMatchObject({
		concept: 'CANCELLATION_FEE',
		amount: 80000,
		payee: 'Luz Marina Restrepo'
	});
	expect(movementsOf(id)).toHaveLength(3);
	expect((await money(id)).owedToClient).toBe(1100000);
});

test("a retention above what its side holds is refused with the statement's message, and writes nothing", async () => {
	const id = await cancelledWithMoney();
	const { sources } = (await detail(id)).money.concepts.CANCELLATION_FEE;
	expect(sources).toEqual({
		INSTALLMENTS: { cap: 800000, message: 'Supera lo pagado ($800.000).' },
		DEPOSIT: { cap: 300000, message: 'Supera el depósito recibido ($300.000).' }
	});
	for (const [source, amount] of [
		['INSTALLMENTS', '800.001'],
		['DEPOSIT', '300.001']
	] as const) {
		const result = await recordOrderPayment(db, typedPayment(id, fee(source, amount)), MANAGER);
		expect(result).toMatchObject({ ok: false, errors: { amount: sources[source].message } });
	}
	expect(movementsOf(id)).toHaveLength(2);
});

test('only a cancelled order reads «A favor del cliente», and only a billed one names its cuenta', async () => {
	const [billedId] = await billed();
	const unbilled = await cancelledWithMoney();
	const billedMoney = await money(billedId);
	expect(billedMoney).toHaveProperty('balance');
	expect(billedMoney).toHaveProperty('receivable', null);
	expect(billedMoney).not.toHaveProperty('owedToClient');
	const unbilledMoney = await money(unbilled);
	expect(unbilledMoney).toMatchObject({ owedToClient: 1100000 });
	expect(unbilledMoney).not.toHaveProperty('balance');
	expect(unbilledMoney).not.toHaveProperty('receivable');
});

test('each half of a pair is offset on its own from Caja', async () => {
	const id = await cancelledWithMoney();
	const feeHalf = await recordPayment(id, fee('INSTALLMENTS', '150.000'));
	const offset = {
		reverses_id: String(feeHalf.id),
		payment_method: 'CASH',
		movement_date: '2026-08-02'
	};
	expect(await recordOffset(db, offset, MANAGER)).toMatchObject({ ok: true });
	expect(movementsOf(id).slice(2)).toEqual([
		expect.objectContaining({ concept: 'INSTALLMENT_REFUND', amount: -150000, reverses_id: null }),
		expect.objectContaining({ concept: 'CANCELLATION_FEE', amount: 150000, reverses_id: null }),
		expect.objectContaining({
			concept: 'CANCELLATION_FEE',
			amount: -150000,
			reverses_id: feeHalf.id
		})
	]);
});

test('above the balance or what was paid saves; above the deposit held is refused', async () => {
	const id = await create();
	await recordPayment(id, { amount: '1.500.000' }, SALES);
	await recordPayment(id, { concept: 'INSTALLMENT_REFUND', amount: '2.000.000' });
	const over = typedPayment(id, { concept: 'DEPOSIT_REFUND', amount: '100.000' });
	expect(await recordOrderPayment(db, over, MANAGER)).toMatchObject({
		ok: false,
		message: 'No hay depósito por devolver.'
	});
	expect(await money(id)).toMatchObject({ paid: -500000, depositReceived: 0 });
});

async function timeline(id: number, actor: Actor = SALES) {
	const entries = await getOrderTimeline(db, id, actor);
	if (null === entries) {
		throw new Error(`Order ${id} not found`);
	}
	return entries;
}

async function editId(id: number): Promise<number> {
	const entry = (await timeline(id)).find(({ action }) => 'EDITED' === action);
	return entry?.id ?? 0;
}

test("the timeline lists the order's events newest first, who and when, without their fields", async () => {
	const id = await create();
	expect(await updateOrder(db, { ...edited1043, id }, SALES)).toMatchObject({ ok: true });
	await advanceOrder(db, { id, status: 'PICKED' }, WAREHOUSE);
	await cancelOrder(db, { id, reason: 'El cliente aplazó el evento' }, MANAGER);
	const entries = await timeline(id);
	expect(
		entries.map(({ action, status, reason, actorUsername }) => ({
			action,
			status,
			reason,
			actorUsername
		}))
	).toEqual([
		{
			action: 'CANCELLED',
			status: 'CANCELLED',
			reason: 'El cliente aplazó el evento',
			actorUsername: 'manager'
		},
		{ action: 'STATUS_CHANGED', status: 'PICKED', reason: null, actorUsername: 'warehouse' },
		{ action: 'EDITED', status: null, reason: null, actorUsername: 'sales' },
		{ action: 'CREATED', status: 'CONFIRMED', reason: null, actorUsername: 'manager' }
	]);
	expect(entries[0].createdAt).toEqual(expect.any(Number));
	expect(entries[0]).not.toHaveProperty('before');
	expect(entries[0]).not.toHaveProperty('after');
	expect(await getOrderTimeline(db, 999, SALES)).toBeNull();
});

test('an edit opens in its named, formatted changes, the client by name and lines per product', async () => {
	const id = await create();
	await updateOrder(db, { ...edited1043, id }, SALES);
	expect(await getOrderChange(db, { order: id, event: await editId(id) }, SALES)).toEqual([
		{ label: 'Cliente', change: 'Luz Marina Restrepo → Jorge Iván Betancur' },
		{ label: 'Teléfono', change: '310 442 8890 → 300 771 2043' },
		{ label: 'Fecha de recogida', change: '16 ago 2026 → 17 ago 2026' },
		{ label: 'Días cobrados', change: '2 → 3' },
		{ label: 'Método de retorno', change: 'Recoge la empresa → Transportador externo' },
		{ label: 'Transportador del retorno', change: '— → Wilson Muñoz' },
		{ label: 'Silla Tiffany dorada', change: 'Cantidad 120 → 100' },
		{ label: 'Copa para vino tinto', change: 'Precio $900 → $1.000' },
		{ label: 'Mesa redonda 10 puestos', change: 'Quitada: 12 × $12.000' },
		{ label: 'Transporte', change: '$180.000 → $150.000' },
		{ label: 'Observaciones para el cliente', change: '— → Portón blanco después del puente' }
	]);
});

test('the discount reads as its percentage, and only when the percentage changes', async () => {
	const id = await create();
	await updateOrder(db, { ...order1043, id, discount_percent: 15 }, SALES);
	expect(await getOrderChange(db, { order: id, event: await editId(id) }, SALES)).toEqual([
		{ label: 'Descuento', change: '10 % → 15 %' }
	]);
	const linesOnly = await create();
	const lines = [{ ...order1043.order_items[0], qty: 100 }, ...order1043.order_items.slice(1)];
	await updateOrder(db, { ...order1043, id: linesOnly, order_items: lines }, SALES);
	const event = await editId(linesOnly);
	expect(await getOrderChange(db, { order: linesOnly, event }, SALES)).toEqual([
		{ label: 'Silla Tiffany dorada', change: 'Cantidad 120 → 100' }
	]);
});

test('a line added back reads as added, with its quantity and price', async () => {
	const id = await create({ ...order1043, order_items: order1043.order_items.slice(0, 1) });
	await updateOrder(db, { ...order1043, id }, SALES);
	const changes = await getOrderChange(db, { order: id, event: await editId(id) }, SALES);
	expect(changes).toEqual([
		{ label: 'Mesa redonda 10 puestos', change: 'Agregada: 12 × $12.000' },
		{ label: 'Copa para vino tinto', change: 'Agregada: 120 × $900' }
	]);
});

test('only an edit of that order opens, and only whoever sees edits sees them whole', async () => {
	const id = await create();
	const other = await create();
	await updateOrder(db, { ...edited1043, id }, SALES);
	const event = await editId(id);
	const created = (await timeline(id)).at(-1)?.id;
	expect(await getOrderChange(db, { order: other, event }, SALES)).toBeNull();
	expect(await getOrderChange(db, { order: id, event: created }, SALES)).toBeNull();
	expect(await getOrderChange(db, { order: id, event: 'x' }, SALES)).toBeNull();
	expect(await getOrderChange(db, { order: id, event }, WAREHOUSE)).toHaveLength(1);
	expect(await getOrderChange(db, { order: id, event }, MANAGER)).toHaveLength(11);
});

test('the timeline names the cuenta billing the order', async () => {
	const [id, receivableId] = await billed();
	const [linked] = await timeline(id);
	expect(linked).toMatchObject({ action: 'RECEIVABLE_LINKED', receivableId, status: null });
});

test('the warehouse and the driver see status changes, cancellations and date changes', async () => {
	const id = await create();
	await updateOrder(db, { ...edited1043, id }, SALES);
	await advanceOrder(db, { id, status: 'PICKED' }, WAREHOUSE);
	await cancelOrder(db, { id, reason: 'El cliente aplazó el evento' }, SALES);
	for (const actor of [WAREHOUSE, DRIVER]) {
		const actions = (await timeline(id, actor)).map(({ action }) => action);
		expect(actions).toEqual(['CANCELLED', 'STATUS_CHANGED', 'RESCHEDULED']);
	}
});

test('the printout carries no carrier, and the company from its settings', async () => {
	const external = { method: 'EXTERNAL_CARRIER', carrier_id: WILSON };
	const id = await create({
		...order1043,
		delivery_attributes: { ...order1043.delivery_attributes, ...external },
		pickup_attributes: { ...order1043.pickup_attributes, ...external }
	});
	const printout = await getOrderPrintout(db, String(id), SALES);
	expect(printout?.company.COMPANY_NAME).toBe('Banquetes Consuelo C');
	expect(JSON.stringify(printout)).not.toMatch(/Wilson|573119085512/);
});

test('an unknown order has no printout; WAREHOUSE and DRIVER print it, for Despachos', async () => {
	const id = await create();
	expect(await getOrderPrintout(db, '99', SALES)).toBeNull();
	for (const actor of [WAREHOUSE, DRIVER]) {
		expect((await getOrderPrintout(db, id, actor))?.order.id).toBe(id);
	}
});

function extend(parent: number, input: object = extension, actor: Actor = SALES) {
	return createExtension(db, { ...input, parent_order_id: String(parent) }, actor);
}

async function deliveredWithExtension(): Promise<{ parent: number; id: number }> {
	const parent = await create({ status: 'DELIVERED' });
	const result = await extend(parent);
	if (!result.ok) {
		throw new Error(JSON.stringify(result.errors));
	}
	return { parent, id: result.id };
}

function orderRow(id: number) {
	return database.prepare('select * from orders where id = ?').get(id);
}

test("an extension works its discount's pesos out from its own lines and days", async () => {
	const parent = await create({ status: 'DELIVERED' });
	const result = await extend(parent, { ...extension, discount_percent: 10 });
	expect(result).toMatchObject({ ok: true });
	const extended = await read(result.ok ? result.id : 0);
	expect(extended).toMatchObject({ discount: 75000, discountPercent: 10, orderTotal: 735000 });
});

test('an extension is born DELIVERED the day after the pickup, copying the original, which stays as it was', async () => {
	const parent = await create({ status: 'DELIVERED' });
	await fixture.editProduct(CHAIRS, { name: 'Silla', rental_price: '3.000' });
	const before = orderRow(parent);
	const result = await extend(parent);
	if (!result.ok) {
		throw new Error(JSON.stringify(result.errors));
	}
	expect(orderRow(parent)).toEqual(before);
	const original = await read(parent);
	expect(await read(result.id)).toMatchObject({
		status: 'DELIVERED',
		parentOrderId: parent,
		client: original.client,
		delivery: original.delivery,
		pickup: original.pickup,
		deliveryDate: '2026-08-17',
		pickupDate: '2026-08-19',
		rentalDays: 3,
		items: [
			{
				product_id: CHAIRS,
				name: 'Silla Tiffany dorada',
				qty: 100,
				list_price: 2500,
				unit_price: 2500,
				line_total: 750000
			}
		],
		transportCost: 60000,
		orderTotal: 810000
	});
	const events = database
		.prepare("select action from events where entity_type = 'ORDER' and entity_id = ?")
		.all(result.id);
	expect(events).toEqual([{ action: 'CREATED' }]);
});

test("an extension's «Nota» is its first nota, in the same batch; a blank one adds none", async () => {
	const parent = await create({ status: 'DELIVERED' });
	const noted = await extend(parent, { ...extension, note: '  Se quedan las sillas  ' });
	const blank = await extend(parent, { ...extension, note: '   ' });
	expect(await thread(noted.ok ? noted.id : 0)).toMatchObject([
		{ text: 'Se quedan las sillas', author: SALES.username }
	]);
	expect(await thread(blank.ok ? blank.id : 0)).toEqual([]);
	expect(await thread(parent)).toEqual([]);
});

test('only an order that exists and is DELIVERED gets an extension', async () => {
	for (const status of [
		'CONFIRMED',
		'OUT_FOR_PICKUP',
		'COMPLETED',
		'CANCELLED'
	] satisfies OrderStatus[]) {
		expect(await extend(await create({ status }))).toMatchObject({
			ok: false,
			message: 'Solo un pedido entregado se puede extender.'
		});
	}
	expect(await extend(99)).toMatchObject({ ok: false, message: 'Ese pedido no existe' });
	expect(database.prepare('select count(*) as count from orders').get()).toEqual({ count: 4 });
});

test("an extension's lines are the original's products, each up to its quantity", async () => {
	const parent = await create({ status: 'DELIVERED' });
	const line = (productId: number, qty: number) => ({
		...extension,
		order_items: [{ product_id: productId, qty, unit_price: 900 }]
	});
	expect(await extend(parent, line(INACTIVE_TABLECLOTH, 1))).toMatchObject({
		ok: false,
		errors: { 'order_items.0.product_id': `No está en el pedido #${parent}` }
	});
	expect(await extend(parent, line(GLASSES, 121))).toMatchObject({
		ok: false,
		errors: { 'order_items.0.qty': `Máximo 120, lo que tiene el pedido #${parent}` }
	});
	expect(await extend(parent, line(GLASSES, 120))).toMatchObject({ ok: true });
});

test('an extension never carries an other-product line: it was sold, not rented', async () => {
	const lines = [order1043.order_items[0], aguardiente];
	const parent = await create({ status: 'DELIVERED', order_items: lines });
	const sold = { ...extension, order_items: [{ ...aguardiente, name: 'Aguardiente' }] };
	expect(await extend(parent, sold)).toMatchObject({
		ok: false,
		errors: { 'order_items.0.product_id': 'Se vendió: no se extiende' }
	});
});

test('an original on days 1–4 and its extension on 5–7 subtract the extended chairs once a day', async () => {
	const parent = await book({
		status: 'DELIVERED',
		delivery: '2026-08-01',
		pickup: '2026-08-04',
		qty: 100
	});
	const lines = [{ product_id: CHAIRS, qty: 60, unit_price: 2500 }];
	expect(
		await extend(parent, { ...extension, pickup_date: '2026-08-07', order_items: lines })
	).toMatchObject({ ok: true });
	for (const [day, available] of [
		['2026-08-01', 400],
		['2026-08-04', 400],
		['2026-08-05', 440],
		['2026-08-07', 440],
		['2026-08-08', 500]
	] as const) {
		expect(await chairsAvailable({ delivery_date: day, pickup_date: day })).toBe(available);
	}
});

test('the original lists its extensions, which keep their link when edited; WAREHOUSE and DRIVER extend nothing', async () => {
	const { parent, id } = await deliveredWithExtension();
	expect((await getOrderDetail(db, parent, SALES))?.extensions).toEqual([
		{ id, status: 'DELIVERED', deliveryDate: '2026-08-17', pickupDate: '2026-08-19' }
	]);
	const edited = { ...extension, delivery_date: '2026-08-17', rental_days: 4, id };
	expect(await updateOrder(db, edited, SALES)).toMatchObject({ ok: true });
	expect((await read(id)).parentOrderId).toBe(parent);
	for (const actor of [WAREHOUSE, DRIVER]) {
		await expect(extend(parent, extension, actor)).rejects.toSatisfy((thrown) =>
			isHttpError(thrown, 403)
		);
	}
});

async function pickedOrder(): Promise<number> {
	const id = await create();
	await advanceOrder(db, { id, status: 'PICKED' }, WAREHOUSE);
	return id;
}

function editOrder(id: number, rentalDays: number) {
	return updateOrder(db, { ...order1043, id, rental_days: rentalDays }, SALES);
}

async function modifiedAfterStagingAt(id: number) {
	return (await getOrderDetail(db, id, WAREHOUSE))?.modifiedAfterStagingAt;
}

test('an edit before picking is no modification after staging; one after picking is, with its time', async () => {
	const before = await create();
	await editOrder(before, 3);
	await advanceOrder(db, { id: before, status: 'PICKED' }, WAREHOUSE);
	expect(await modifiedAfterStagingAt(before)).toBeNull();

	const after = await pickedOrder();
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime(new Date('2026-08-13T16:20:00-05:00'));
	onTestFinished(() => {
		vi.useRealTimers();
	});
	await editOrder(after, 3);
	expect(await modifiedAfterStagingAt(after)).toBe(Date.parse('2026-08-13T21:20:00Z') / 1000);
});

test('a save that only moves dates, money or transport after picking is no modification', async () => {
	const id = await pickedOrder();
	await updateOrder(db, { ...order1043, id, discount_percent: 20 }, SALES);
	await updateOrder(db, { ...order1043, id, transport_cost: 30000 }, SALES);
	expect(orderEvents().filter(({ action }) => 'EDITED' === action)).toHaveLength(2);
	expect(await modifiedAfterStagingAt(id)).toBeNull();
});

test('an edit after picking that changes the client and the dates, not the lines, logs no order_items', async () => {
	const id = await pickedOrder();
	const moved = {
		...order1043,
		id,
		client_name: 'Luz Marina Restrepo de Gómez',
		delivery_date: '2026-08-13'
	};
	expect(await updateOrder(db, moved, SALES)).toEqual({ ok: true, id });
	const edit = orderEvents().filter(({ action }) => 'EDITED' === action);
	expect(edit).toHaveLength(1);
	expect(Object.keys(edit[0].after ?? {})).not.toContain('order_items');
	expect(await modifiedAfterStagingAt(id)).toBeNull();
});

test('a reschedule after picking is no modification, and a line edit after it still is', async () => {
	const id = await pickedOrder();
	await rescheduleTrips(db, { id, pickup_date: '2026-08-17', pickup_time: '10:30' }, DRIVER);
	expect(await modifiedAfterStagingAt(id)).toBeNull();
	const kept = { ...order1043, id, rental_days: 3, ...tripsAt('14:00', '10:30') };
	await updateOrder(db, kept, SALES);
	expect(await modifiedAfterStagingAt(id)).toEqual(expect.any(Number));
});

test("a later status change with the driver's note, or an incident, isn't a modification after staging", async () => {
	const id = await pickedOrder();
	await advanceOrder(db, { id, status: 'OUT_FOR_DELIVERY' }, DRIVER);
	const delivered = { id, status: 'DELIVERED', notes: 'Lo recibió el portero' };
	expect(await advanceOrder(db, delivered, DRIVER)).toEqual({ ok: true, id });
	expect(await reportLost(id)).toMatchObject({ ok: true });
	expect((await read(id)).hasIncident).toBe(true);
	expect(await modifiedAfterStagingAt(id)).toBeNull();
});

test('an extension has no PICKED, and is never modified after staging', async () => {
	const { id } = await deliveredWithExtension();
	const edited = { ...extension, delivery_date: '2026-08-17', rental_days: 4, id };
	expect(await updateOrder(db, edited, SALES)).toMatchObject({ ok: true });
	expect(await modifiedAfterStagingAt(id)).toBeNull();
});

async function deliveredWithDeposit(): Promise<number> {
	const id = await create({ status: 'OUT_FOR_PICKUP' });
	await recordPayment(id, { amount: '1.173.600' }, SALES);
	await recordPayment(id, { concept: 'SECURITY_DEPOSIT', amount: '200.000' }, SALES);
	return id;
}

const damage = (source: string, amount: string, fields: Record<string, string> = {}) => ({
	concept: 'DAMAGE_CHARGE',
	fee_source: source,
	amount,
	description: '2 sillas perdidas en el evento',
	...fields
});

function reverseOnlyIncident() {
	const [{ order_id }] = database.prepare('select order_id from incidents').all();
	const input = {
		order_id: String(order_id),
		incident_description: 'Era de otro pedido',
		items: []
	};
	return saveIncident(db, input, MANAGER);
}

test('a damage charge is refused while the order has no active incident, reversed ones included', async () => {
	const id = await deliveredWithDeposit();
	const tryCharge = () => recordOrderPayment(db, typedPayment(id, damage('NEW', '50.000')), SALES);
	const refused = {
		ok: false,
		message: 'El cobro por novedad necesita una novedad activa en el pedido.',
		errors: {}
	};
	expect(await tryCharge()).toEqual(refused);
	expect(await reportLost(id)).toMatchObject({ ok: true });
	expect(await reverseOnlyIncident()).toMatchObject({ ok: true });
	expect(await tryCharge()).toEqual(refused);
	expect(movementsOf(id)).toHaveLength(2);
});

test('with an active incident, the office and the driver record a damage charge in new money', async () => {
	const id = await deliveredWithDeposit();
	expect(await reportLost(id)).toMatchObject({ ok: true });
	const transfer = { payment_method: 'TRANSFER' };
	const other = { payment_method: 'OTHER', other_method: 'Trueque' };
	await recordPayment(id, damage('NEW', '10.000', transfer), ADMIN);
	await recordPayment(id, damage('NEW', '20.000', other), MANAGER);
	await recordPayment(id, damage('NEW', '30.000'), SALES);
	const byDriver = await recordPayment(id, damage('NEW', '40.000'), DRIVER);
	expect(byDriver).toMatchObject({
		concept: 'DAMAGE_CHARGE',
		amount: 40000,
		payment_method: 'CASH',
		payee: 'Luz Marina Restrepo',
		created_by: 'driver'
	});
	expect(JSON.parse(String(byDriver.attributes))).toMatchObject({
		description: '2 sillas perdidas en el evento'
	});
	expect(await money(id)).toMatchObject({
		paid: 1173600,
		balance: 0,
		depositReceived: 200000,
		damageCharged: 100000
	});
});

test('«Retener del depósito» writes the charge with its paired retention, no method, and the deposit held drops', async () => {
	const id = await deliveredWithDeposit();
	expect(await reportLost(id)).toMatchObject({ ok: true });
	const kept = await recordPayment(id, damage('DEPOSIT', '150.000'), DRIVER);
	expect(movementsOf(id).slice(2)).toEqual([
		expect.objectContaining({ concept: 'DEPOSIT_REFUND', amount: -150000, reverses_id: null }),
		expect.objectContaining({ concept: 'DAMAGE_CHARGE', amount: 150000, reverses_id: null })
	]);
	expect(kept).toMatchObject({ payment_method: 'OTHER', created_by: 'driver' });
	expect(JSON.parse(String(kept.attributes))).toMatchObject({
		other_method: 'Retenido del depósito'
	});
	expect(await money(id)).toMatchObject({
		paid: 1173600,
		balance: 0,
		depositReceived: 50000,
		damageCharged: 150000
	});
});

test('«Retener del depósito» is capped at the deposit held, and charging more takes new money', async () => {
	const id = await deliveredWithDeposit();
	expect(await reportLost(id)).toMatchObject({ ok: true });
	const over = await recordOrderPayment(
		db,
		typedPayment(id, damage('DEPOSIT', '200.001')),
		MANAGER
	);
	const message = 'Supera el depósito recibido ($200.000). Cobra el resto con «Dinero nuevo».';
	expect(over).toEqual({ ok: false, message, errors: { amount: message } });
	expect(movementsOf(id)).toHaveLength(2);
	await recordPayment(id, damage('DEPOSIT', '200.000'));
	await recordPayment(id, damage('NEW', '100.000'));
	expect(await money(id)).toMatchObject({ depositReceived: 0, damageCharged: 300000 });
});

test('a damage charge needs a description, and never comes from the payments', async () => {
	const id = await deliveredWithDeposit();
	expect(await reportLost(id)).toMatchObject({ ok: true });
	const tryCharge = (fields: Record<string, string>) =>
		recordOrderPayment(db, typedPayment(id, { ...damage('NEW', '50.000'), ...fields }), SALES);
	expect(await tryCharge({ description: '  ' })).toMatchObject({
		ok: false,
		errors: { description: 'Escribe qué se cobra' }
	});
	expect(await tryCharge({ fee_source: 'INSTALLMENTS' })).toMatchObject({
		ok: false,
		errors: { fee_source: expect.any(String) }
	});
	expect(movementsOf(id)).toHaveLength(2);
});

test('the payment list pairs a deposit-sourced charge with its retention, and each half is offset on its own', async () => {
	const id = await deliveredWithDeposit();
	expect(await reportLost(id)).toMatchObject({ ok: true });
	const kept = await recordPayment(id, damage('DEPOSIT', '150.000'));
	const fresh = await recordPayment(id, damage('NEW', '30.000'));
	const payments = (await detail(id)).payments.slice(2);
	expect(payments).toEqual([
		expect.objectContaining({
			concept: 'DEPOSIT_REFUND',
			pairedReceiptNumber: kept.receipt_number
		}),
		expect.objectContaining({
			concept: 'DAMAGE_CHARGE',
			description: '2 sillas perdidas en el evento',
			pairedReceiptNumber: expect.any(Number)
		}),
		expect.objectContaining({ id: fresh.id, pairedReceiptNumber: null })
	]);
	const offset = {
		reverses_id: String(kept.id),
		payment_method: 'CASH',
		movement_date: '2026-08-02'
	};
	expect(await recordOffset(db, offset, MANAGER)).toMatchObject({ ok: true });
	expect((await money(id)).damageCharged).toBe(30000);
});

test('a new-money charge right after an ordinary deposit refund of the same amount pairs with nothing', async () => {
	const id = await deliveredWithDeposit();
	expect(await reportLost(id)).toMatchObject({ ok: true });
	await recordPayment(id, { concept: 'DEPOSIT_REFUND', amount: '50.000' });
	await recordPayment(id, damage('NEW', '50.000'));
	const payments = (await detail(id)).payments.slice(2);
	expect(payments).toEqual([
		expect.objectContaining({ concept: 'DEPOSIT_REFUND', pairedReceiptNumber: null }),
		expect.objectContaining({ concept: 'DAMAGE_CHARGE', pairedReceiptNumber: null })
	]);
});

test('a damage charge stays out of Pagado, Saldo, what the client is owed and the cuenta de cobro', async () => {
	const charged = async (fields: Record<string, unknown>) => {
		const orderId = await create(fields);
		await recordPayment(orderId, { amount: '500.000' }, SALES);
		await recordPayment(orderId, { concept: 'SECURITY_DEPOSIT', amount: '200.000' }, SALES);
		expect(await reportLost(orderId)).toMatchObject({ ok: true });
		await recordPayment(orderId, damage('NEW', '90.000'), SALES);
		return orderId;
	};
	const id = await charged({ status: 'OUT_FOR_PICKUP' });
	expect(await money(id)).toMatchObject({ paid: 500000, balance: 673600, damageCharged: 90000 });
	const issued = await issueReceivable(db, { orders: [id], payment_terms: 'Contado' }, SALES);
	if (!issued.ok) {
		throw new Error(issued.message);
	}
	const receivable = await getReceivableDetail(db, issued.id, SALES);
	expect(receivable).toMatchObject({ paid: 500000, balance: 673600 });
	expect(receivable?.payments.map((payment) => payment.concept)).toEqual(['INSTALLMENT']);
	const cancelled = await charged({ status: 'CANCELLED', cancelledFrom: 'OUT_FOR_DELIVERY' });
	expect((await money(cancelled)).owedToClient).toBe(700000);
});

test("cash from a damage charge counts on the driver's Efectivo por entregar; one kept from the deposit doesn't", async () => {
	const driver = await fixture.employee({ roles: ['DRIVER'] });
	const id = await deliveredWithDeposit();
	expect(await reportLost(id)).toMatchObject({ ok: true });
	await recordPayment(id, damage('NEW', '40.000'), driver);
	await recordPayment(id, damage('DEPOSIT', '100.000'), driver);
	const tab = { employee_id: driver.employeeId, from: '2026-08-01', to: '2026-08-01' };
	expect((await getCashStatement(db, tab, MANAGER))?.closing).toBe(40000);
});

const LATE_EDIT_REFUSED = 'Un pedido en recogida o completado solo lo editan Gerente o Admin.';
const CANCELLED_EDIT_REFUSED = 'Un pedido cancelado no se puede editar.';
const EXTEND_REFUSED = 'Solo un pedido entregado se puede extender.';
const NOT_CANCELLABLE = (state: string) => `Un pedido ${state} no se puede cancelar.`;
const ALREADY_CANCELLED = 'El pedido ya está cancelado.';
const NO_DESPACHOS = 'El pedido se canceló antes de salir.';
const NO_RECEIVABLE = 'Un pedido cancelado no va en una cuenta de cobro.';

const OPEN: OrderAllows = {
	edit: null,
	extend: EXTEND_REFUSED,
	cancel: null,
	correctStatus: ROLE_REFUSED,
	payment: null,
	receivable: null,
	despachos: null,
	clientLink: null,
	incident: INCIDENT_REFUSAL,
	setResponsible: null
};

const ON_THE_ROAD_ALLOWS = OPEN;

const ALLOWS_BY_STATUS: [OrderStatus, OrderAllows][] = [
	['CONFIRMED', OPEN],
	['PICKED', OPEN],
	['OUT_FOR_DELIVERY', ON_THE_ROAD_ALLOWS],
	[
		'DELIVERED',
		{ ...ON_THE_ROAD_ALLOWS, extend: null, cancel: NOT_CANCELLABLE('entregado'), incident: null }
	],
	[
		'OUT_FOR_PICKUP',
		{
			...ON_THE_ROAD_ALLOWS,
			edit: LATE_EDIT_REFUSED,
			cancel: NOT_CANCELLABLE('en ruta de recogida'),
			incident: null
		}
	],
	[
		'COMPLETED',
		{ ...OPEN, edit: LATE_EDIT_REFUSED, cancel: NOT_CANCELLABLE('completado'), incident: null }
	],
	[
		'CANCELLED',
		{
			...OPEN,
			edit: CANCELLED_EDIT_REFUSED,
			cancel: ALREADY_CANCELLED,
			receivable: NO_RECEIVABLE,
			despachos: NO_DESPACHOS
		}
	]
];

test.each(ALLOWS_BY_STATUS)(
	"a %s order's detail allows what its status permits",
	async (status, allows) => {
		const id = await create({ status });
		expect((await getOrderDetail(db, id, SALES))?.allows).toEqual(allows);
	}
);

test('DRIVER and WAREHOUSE read the detail with every action refused by role', async () => {
	const id = await create({ status: 'DELIVERED' });
	const refused = 'Tu rol no permite hacerlo';
	for (const actor of [DRIVER, WAREHOUSE]) {
		expect((await getOrderDetail(db, id, actor))?.allows).toMatchObject({
			edit: refused,
			extend: refused,
			cancel: refused,
			receivable: refused,
			clientLink: refused
		});
	}
	expect((await getOrderDetail(db, id, WAREHOUSE))?.allows.payment).toBe(refused);
});

test('a cancelled order that was already on its way still opens in Despachos', async () => {
	const id = await create({ status: 'OUT_FOR_DELIVERY' });
	await cancelOrder(db, { id, reason: 'El cliente aplazó el evento' }, SALES);
	expect((await getOrderDetail(db, id, SALES))?.allows.despachos).toBeNull();
});

test('a paid order greys «Registrar pago» with the refusal its write returns, until a refund reopens it', async () => {
	const id = await create({ deposit_amount: 0 });
	await recordPayment(id, { amount: '1.173.600' }, SALES);
	const reason = 'Este pedido ya está pagado.';
	expect((await getOrderDetail(db, id, SALES))?.allows.payment).toBe(reason);
	expect(await recordOrderPayment(db, typedPayment(id), SALES)).toMatchObject({
		ok: false,
		message: reason
	});
	await recordPayment(id, { concept: 'INSTALLMENT_REFUND', amount: '10.000' });
	expect((await getOrderDetail(db, id, SALES))?.allows.payment).toBeNull();
});

test('a billed order greys «Registrar pago» and «Emitir cuenta de cobro» with their writes’ refusals', async () => {
	const id = await create({ deposit_amount: 0 });
	const issued = await issueReceivable(db, { orders: [id], payment_terms: 'Contado' }, SALES);
	const receivableId = issued.ok ? issued.id : 0;
	const allows = (await getOrderDetail(db, id, SALES))?.allows;
	const payment = `El pago va en la cuenta de cobro Nº ${receivableId}.`;
	const receivable = `Este pedido ya está en la cuenta de cobro Nº ${receivableId}.`;
	expect(allows).toMatchObject({ payment, receivable });
	expect(await recordOrderPayment(db, typedPayment(id), SALES)).toMatchObject({
		ok: false,
		message: payment
	});
	const again = await issueReceivable(db, { orders: [id], payment_terms: 'Contado' }, SALES);
	expect(again).toMatchObject({ ok: false, message: receivable });
});

test('a cancelled order is refused a cuenta de cobro with the reason its menu reads', async () => {
	const id = await create({ status: 'CANCELLED' });
	const issued = await issueReceivable(db, { orders: [id], payment_terms: 'Contado' }, SALES);
	expect(issued).toMatchObject({ ok: false, message: NO_RECEIVABLE });
});

function refusedWith(result: SaveResult, reason: string | null) {
	expect(result).toMatchObject(null === reason ? { ok: true } : { ok: false, message: reason });
}

const EDITORS = { SALES, MANAGER, ADMIN };

const EDIT_BY_ROLE: [keyof typeof EDITORS, OrderStatus, string | null][] = [
	['SALES', 'DELIVERED', null],
	['SALES', 'OUT_FOR_PICKUP', LATE_EDIT_REFUSED],
	['SALES', 'COMPLETED', LATE_EDIT_REFUSED],
	['SALES', 'CANCELLED', CANCELLED_EDIT_REFUSED],
	['MANAGER', 'OUT_FOR_PICKUP', null],
	['MANAGER', 'COMPLETED', null],
	['MANAGER', 'CANCELLED', CANCELLED_EDIT_REFUSED],
	['ADMIN', 'OUT_FOR_PICKUP', null],
	['ADMIN', 'COMPLETED', null],
	['ADMIN', 'CANCELLED', CANCELLED_EDIT_REFUSED]
];

test.each(EDIT_BY_ROLE)(
	'%s editing a %s order: allows and the save agree',
	async (role, status, reason) => {
		const actor = EDITORS[role];
		const id = await create({ status });
		expect((await getOrderDetail(db, id, actor))?.allows.edit).toBe(reason);
		refusedWith(await updateOrder(db, { ...order1043, id, rental_days: 3 }, actor), reason);
	}
);

test.each(ALLOWS_BY_STATUS)(
	'on a %s order each write agrees with its allows entry',
	async (status) => {
		const [edited, extended, cancelled] = [
			await create({ status }),
			await create({ status }),
			await create({ status })
		];
		const allowsOf = async (id: number) => (await getOrderDetail(db, id, SALES))!.allows;
		const { edit } = await allowsOf(edited);
		const { extend: extendable } = await allowsOf(extended);
		const { cancel } = await allowsOf(cancelled);
		refusedWith(await updateOrder(db, { ...order1043, id: edited }, SALES), edit);
		refusedWith(await extend(extended), extendable);
		const reason = 'El cliente aplazó el evento';
		refusedWith(await cancelOrder(db, { id: cancelled, reason }, SALES), cancel);
	}
);

function quoteOf1043(fields: Record<string, unknown> = {}) {
	return fixture.quote({
		client_id: LUZ_MARINA,
		client_name: 'Luz Marina Restrepo',
		event_date: order1043.event_date,
		rental_days: 2,
		quote_items: order1043.order_items,
		discount_percent: 10,
		transport_cost: 180000,
		...address,
		...fields
	});
}

function convertWithoutForce(quote: number, fields: Record<string, unknown> = {}) {
	return convertQuote(db, { quote, order: { ...order1043, ...fields } }, SALES);
}

function countOrders(): number {
	return Number(database.prepare('select count(*) as total from orders').get()?.total);
}

test('converting saves a CONFIRMED order and links the quote, ORDER CREATED and QUOTE CONVERTED in one batch', async () => {
	const quote = await quoteOf1043();
	const result = await convertWithoutForce(quote);
	if (!result.ok) {
		throw new Error(JSON.stringify(result));
	}
	expect(await read(result.id)).toMatchObject({
		status: 'CONFIRMED',
		clientId: LUZ_MARINA,
		orderTotal: 1173600
	});
	expect(await getQuote(db, quote, SALES)).toMatchObject({
		orderId: result.id,
		state: 'CONVERTED'
	});
	const events = database
		.prepare(
			`select entity_type, entity_id, action, before, after from events
			where action != 'CREATED' or entity_type = 'ORDER' order by id`
		)
		.all();
	expect(events).toEqual([
		expect.objectContaining({ entity_type: 'ORDER', entity_id: result.id, action: 'CREATED' }),
		{
			entity_type: 'QUOTE',
			entity_id: quote,
			action: 'CONVERTED',
			before: '{"order_id":null}',
			after: `{"order_id":${result.id}}`
		}
	]);
	expect(orderEvents()).toEqual([
		expect.objectContaining({
			action: 'CREATED',
			after: expect.objectContaining({ status: 'CONFIRMED' })
		})
	]);
	expect(await getSourceQuoteId(db, result.id, SALES)).toBe(quote);
});

test("converting carries the posted observaciones and makes the «Nota» the order's first nota, never the quote's notas", async () => {
	const quote = await quoteOf1043({ observations: 'Incluye montaje' });
	await addNote(db, { subject: 'QUOTE', id: quote, text: 'Cliente difícil' }, SALES);
	const result = await convertWithoutForce(quote, {
		observations: 'Incluye montaje',
		note: 'Pidió factura'
	});
	const id = result.ok ? result.id : 0;
	expect((await read(id)).observations).toBe('Incluye montaje');
	expect((await thread(id))?.map((note) => note.text)).toEqual(['Pidió factura']);
	const blank = await convertWithoutForce(await quoteOf1043(), { note: ' ' });
	expect(await thread(blank.ok ? blank.id : 0)).toEqual([]);
});

test('the quoted lines stay frozen, an inactive product’s too; a line added takes the catalog', async () => {
	const lines = [
		{ product_id: CHAIRS, qty: 120, unit_price: 2200 },
		{ product_id: GLASSES, qty: 120, unit_price: 900 }
	];
	const quote = await quoteOf1043({ quote_items: lines, discount_percent: 0 });
	await fixture.editProduct(CHAIRS, { name: 'Silla Tiffany', rental_price: '2800' });
	await fixture.editProduct(GLASSES, { active: 'off' });
	const added = [...lines, { product_id: TABLES, qty: 12, unit_price: 12000 }];
	const result = await convertWithoutForce(quote, { order_items: added, discount_percent: 0 });
	const order = await read(result.ok ? result.id : 0);
	expect(order.items.map((item) => [item.name, item.list_price, item.unit_price])).toEqual([
		['Silla Tiffany dorada', 2500, 2200],
		['Copa para vino tinto', 900, 900],
		['Mesa redonda 10 puestos', 12000, 12000]
	]);
});

test('what is short comes back once, writing nothing; «Guardar de todos modos» saves', async () => {
	const lines = [{ product_id: CHAIRS, qty: 600, unit_price: 2500 }];
	const quote = await quoteOf1043({ quote_items: lines, discount_percent: 0 });
	const short = await convertWithoutForce(quote, { order_items: lines, discount_percent: 0 });
	expect(short).toMatchObject({
		ok: false,
		shortages: [{ productId: CHAIRS, name: 'Silla Tiffany dorada', short: 100 }]
	});
	expect([countOrders(), (await getQuote(db, quote, SALES))?.state]).toEqual([0, 'VALID']);
	const order = { ...order1043, order_items: lines, discount_percent: 0 };
	const forced = await convertQuote(db, { quote, order, force: true }, SALES);
	expect(forced).toMatchObject({ ok: true });
	expect(countOrders()).toBe(1);
});

test('with nothing short it saves at once, and with $0 paid it offers «Registrar pago»', async () => {
	const result = await convertWithoutForce(await quoteOf1043());
	if (!result.ok) {
		throw new Error(JSON.stringify(result));
	}
	const detail = await getOrderDetail(db, result.id, SALES);
	if (null === detail) {
		throw new Error('No order');
	}
	expect(detail.status).toBe('CONFIRMED');
	expect(detail.money.rows.find((row) => 'paid' === row.kind)?.amount).toBe(0);
	const offer = paymentOffer(SALES, orderPaymentTarget(detail));
	expect(offer.ok && offer.modes.map(({ mode }) => mode)).toContain('INSTALLMENT');
});

test('a missing, converted or expired quote is refused with its message, and nothing is written', async () => {
	vi.useFakeTimers({ toFake: ['Date'] });
	onTestFinished(() => {
		vi.useRealTimers();
	});
	vi.setSystemTime(new Date('2026-08-01T15:00:00Z'));
	const converted = await quoteOf1043();
	expect(await convertWithoutForce(converted)).toMatchObject({ ok: true });
	const expiring = await quoteOf1043({ valid_until: '2026-08-01' });
	vi.setSystemTime(new Date('2026-08-02T15:00:00Z'));
	expect(await convertWithoutForce(99)).toMatchObject({
		ok: false,
		message: 'Esa cotización no existe'
	});
	expect(await convertWithoutForce(converted)).toMatchObject({
		ok: false,
		message: `La cotización #${converted} ya se convirtió en pedido.`
	});
	expect(await convertWithoutForce(expiring)).toMatchObject({
		ok: false,
		message: `La cotización #${expiring} está vencida: edítala con una nueva fecha de vigencia para convertirla.`
	});
	expect(countOrders()).toBe(1);
});

test('«Cliente nuevo» on a conversion makes one contact, the order’s', async () => {
	const quote = await quoteOf1043();
	const fresh = { client_id: null, client_name: 'Gloria Henao', client_phone: '315 220 7781' };
	const result = await convertWithoutForce(quote, fresh);
	const [contact] = contactsByPhone('573152207781');
	expect(contactsByPhone('573152207781')).toHaveLength(1);
	expect((await read(result.ok ? result.id : 0)).clientId).toBe(contact.id);
});

test('a quote’s «Por acordar» transport is refused on its order until a number is typed; 0 saves', async () => {
	const quote = await quoteOf1043({ transport_cost: null });
	const empty = await convertWithoutForce(quote, { transport_cost: undefined });
	expect(empty).toMatchObject({ ok: false, errors: { transport_cost: expect.any(String) } });
	expect([countOrders(), (await getQuote(db, quote, SALES))?.state]).toEqual([0, 'VALID']);
	const result = await convertWithoutForce(quote, { transport_cost: 0 });
	expect(await read(result.ok ? result.id : 0)).toMatchObject({
		transportCost: 0,
		orderTotal: 993600
	});
});

test('WAREHOUSE and DRIVER get a 403 converting a quote, and nothing is written', async () => {
	const quote = await quoteOf1043();
	for (const actor of [WAREHOUSE, DRIVER]) {
		const refusal = await convertQuote(db, { quote, order: order1043 }, actor).catch(
			(caught) => caught
		);
		expect(isHttpError(refusal, 403)).toBe(true);
	}
	expect(countOrders()).toBe(0);
});

async function requotedOrder(fields: Record<string, unknown> = {}) {
	const id = await create({
		order_items: [
			{ product_id: CHAIRS, qty: 120, unit_price: 2200 },
			{ product_id: TABLES, qty: 12, unit_price: 12000 }
		],
		discount_percent: 5,
		transport_cost: 90000,
		observations: 'Entrar por el portón de servicio',
		...fields
	});
	await fixture.editProduct(CHAIRS, { name: 'Silla Tiffany oro', rental_price: '2800' });
	await fixture.editProduct(TABLES, { active: 'off' });
	return id;
}

test('«Cotizar de nuevo» fills the quote from the order at today’s prices, in any status', async () => {
	for (const status of ['CONFIRMED', 'COMPLETED', 'CANCELLED'] satisfies OrderStatus[]) {
		const id = await requotedOrder({ status });
		expect(await getOrderRequote(db, String(id), SALES)).toEqual({
			source: { kind: 'ORDER', id },
			removed: ['Mesa redonda 10 puestos'],
			isClientBanned: false,
			draft: {
				clientId: LUZ_MARINA,
				client: { name: 'Luz Marina Restrepo', phone: '573104428890', whatsapp: null },
				address1: address.address_1,
				address2: address.address_2,
				rentalDays: 2,
				discount: 33600,
				discountPercent: 5,
				transportCost: 90000,
				transportedBy: 'COMPANY',
				observations: null,
				items: [
					{
						product_id: CHAIRS,
						name: 'Silla Tiffany oro',
						qty: 120,
						list_price: 2800,
						unit_price: 2800,
						line_total: 672000
					}
				]
			}
		});
		await fixture.editProduct(CHAIRS, { name: 'Silla Tiffany dorada', rental_price: '2500' });
		await fixture.editProduct(TABLES, { active: 'on' });
	}
});

test("«Cotizar de nuevo» carries the discount's percentage", async () => {
	const id = await requotedOrder({ discount_percent: 50 });
	const copy = await getOrderRequote(db, id, SALES);
	const { discountPercent, discount, items } = copy?.draft ?? {};
	expect([discountPercent, discount, items?.[0].line_total]).toEqual([50, 336000, 672000]);
});

test("converting carries the quote's percentage and works its pesos out from the order's lines", async () => {
	const quote = await quoteOf1043({ discount_percent: 10 });
	const lines = [{ product_id: CHAIRS, qty: 100, unit_price: 2500 }];
	const result = await convertWithoutForce(quote, { order_items: lines, discount_percent: 10 });
	const order = await read(result.ok ? result.id : 0);
	expect(order).toMatchObject({ itemsTotal: 500000, discount: 50000, discountPercent: 10 });
});

test('«Cotizar de nuevo» reads who transports from the delivery method: a client pickup is the client', async () => {
	const pickedUp = await create({
		delivery_attributes: { ...address, time: '08:00', method: 'CLIENT_PICKUP' },
		pickup_attributes: { ...address, time: '08:00', method: 'COMPANY_PICKUP' }
	});
	expect((await getOrderRequote(db, pickedUp, SALES))?.draft.transportedBy).toBe('CLIENT');
	const mixed = await create({
		pickup_attributes: { ...address, time: '08:00', method: 'CLIENT_RETURN' }
	});
	expect((await getOrderRequote(db, mixed, SALES))?.draft.transportedBy).toBe('COMPANY');
});

test('«Cotizar de nuevo» writes nothing; no such order is null; WAREHOUSE and DRIVER get a 403', async () => {
	const id = await requotedOrder();
	const count = () => database.prepare('select count(*) as total from events').get()?.total;
	const before = count();
	expect(await getOrderRequote(db, id, SALES)).not.toBeNull();
	expect(count()).toBe(before);
	expect(await getOrderRequote(db, 99, SALES)).toBeNull();
	expect(await getOrderRequote(db, 'x', SALES)).toBeNull();
	for (const actor of [WAREHOUSE, DRIVER]) {
		const refusal = await getOrderRequote(db, id, actor).catch((caught) => caught);
		expect(isHttpError(refusal, 403)).toBe(true);
	}
});

test('an other-product line saves its typed name and price, charged once, and takes the discount', async () => {
	const lines = [order1043.order_items[0], aguardiente];
	const id = await create({ ...order1043, rental_days: 3, order_items: lines });
	const order = await read(id);
	expect(order.items).toEqual([
		expect.objectContaining({ product_id: CHAIRS, line_total: 900000 }),
		{
			product_id: -1,
			name: 'Aguardiente',
			qty: 10,
			list_price: 50000,
			unit_price: 50000,
			line_total: 500000
		}
	]);
	expect(order).toMatchObject({ itemsTotal: 1400000, discount: 140000 });
});

test("an other-product line's blank name or missing price is refused on its field; $0 saves", async () => {
	const refused = [
		[{ ...aguardiente, name: '  ' }, 'order_items.0.name'],
		[{ product_id: -1, qty: 1, unit_price: 0 }, 'order_items.0.name'],
		[{ ...aguardiente, unit_price: null }, 'order_items.0.unit_price']
	] as const;
	for (const [line, field] of refused) {
		const result = await convert({ ...order1043, order_items: [line] });
		expect(result).toMatchObject({ ok: false, errors: { [field]: expect.any(String) } });
	}
	const courtesy = [{ ...aguardiente, unit_price: 0 }];
	expect(await convert({ ...order1043, order_items: courtesy })).toMatchObject({ ok: true });
});

test('two other-product lines may share a name; a positive id still has to be an active product', async () => {
	const twice = [aguardiente, { ...aguardiente, product_id: -2 }];
	expect(await convert({ ...order1043, order_items: twice })).toMatchObject({ ok: true });
	const unknown = [{ product_id: 9999, qty: 1, unit_price: 0 }];
	expect(await convert({ ...order1043, order_items: unknown })).toMatchObject({
		ok: false,
		errors: { 'order_items.0.product_id': expect.any(String) }
	});
});

test("an edit keeps an other-product line's id; renaming or repricing it reads as a change to it", async () => {
	const id = await create({ ...order1043, order_items: [aguardiente] });
	const renamed = { ...aguardiente, name: 'Ron', unit_price: 40000 };
	await updateOrder(db, { ...order1043, id, order_items: [renamed] }, SALES);
	expect((await read(id)).items[0]).toMatchObject({
		product_id: -1,
		name: 'Ron',
		list_price: 40000
	});
	expect(await getOrderChange(db, { order: id, event: await editId(id) }, SALES)).toEqual([
		{ label: 'Ron', change: 'Nombre Aguardiente → Ron · Precio $50.000 → $40.000' }
	]);
});

test('an other-product line holds no stock: no availability, no shortage', async () => {
	const lines = [{ ...aguardiente, qty: 100000 }];
	const dates = { delivery_date: '2026-08-14', pickup_date: '2026-08-16' };
	const id = await fixture.order({ ...order1043, ...dates, order_items: lines, force: false });
	expect(id).toEqual(expect.any(Number));
	const availability = await getAvailability(db, { ...dates, product_ids: null }, SALES);
	expect(availability.some(({ productId }) => productId < 0)).toBe(false);
});

test('the details of several orders read in as many statements as one, each as its own detail, the unknown left out', async () => {
	const { parent, id: extensionId } = await deliveredWithExtension();
	await fixture.payment(parent, { concept: 'INSTALLMENT', amount: '500.000' });
	await fixture.payment(parent, { concept: 'SECURITY_DEPOSIT', amount: '200.000' });
	await addNote(db, { subject: 'ORDER', id: parent, text: 'Llamar antes' }, SALES);
	const cancelled = await create();
	await fixture.payment(cancelled, { concept: 'INSTALLMENT', amount: '100.000' });
	await cancelOrder(db, { id: cancelled, reason: 'El cliente aplazó el evento' }, SALES);
	await addNote(db, { subject: 'ORDER', id: cancelled, text: 'Devolver el abono' }, SALES);
	const forOne = await countStatements(db, () => getOrderDetails(db, [parent], SALES));
	const ids = [parent, extensionId, cancelled, 9999];
	expect(await countStatements(db, () => getOrderDetails(db, ids, SALES))).toBe(forOne);
	const details = await getOrderDetails(db, ids, SALES);
	expect([...details.keys()].sort()).toEqual([parent, extensionId, cancelled].sort());
	for (const id of [parent, extensionId, cancelled]) {
		expect(details.get(id)).toEqual(await getOrderDetail(db, id, SALES));
	}
	expect(details.get(parent)?.extensions).toHaveLength(1);
	expect(details.get(parent)?.payments).toHaveLength(2);
	expect(details.get(cancelled)?.cancellation).not.toBeNull();
	expect(details.get(cancelled)?.notes).toHaveLength(1);
});

test.each([
	['COMPLETED', 'El pedido ya está completado.'],
	['CANCELLED', 'El pedido está cancelado.']
] satisfies [OrderStatus, string][])(
	'a %s order greys «Cambiar estado» with the refusal advancing returns',
	async (status, reason) => {
		const id = await create({ status });
		expect(getDespachosAllows(await detail(id), DRIVER).status).toBe(reason);
		expect(await advanceOrder(db, { id, status: 'DELIVERED' }, DRIVER)).toMatchObject({
			ok: false,
			message: reason
		});
	}
);

test('an order with a next status allows «Marcar como …»', async () => {
	const id = await create({ status: 'PICKED' });
	expect(getDespachosAllows(await detail(id), DRIVER).status).toBeNull();
});

test('Despachos greys «Reportar novedad» with the refusal reporting returns', async () => {
	const early = await create({ status: 'CONFIRMED' });
	const reason = 'Se reporta solo con el pedido entregado, en ruta de recogida o completado.';
	expect(getDespachosAllows(await detail(early), DRIVER).incident).toBe(reason);
	expect(await reportLost(early)).toMatchObject({ ok: false, message: reason });
	const delivered = await create({ status: 'DELIVERED' });
	expect(getDespachosAllows(await detail(delivered), DRIVER).incident).toBeNull();
});

const NO_CHANGE = 'No cambiaste nada';
const DELIVERY_LOCKED = 'La entrega ya no se puede reprogramar.';
const PICKUP_LOCKED = 'La recogida ya no se puede reprogramar.';

function tripsOf(id: number) {
	const row = database
		.prepare(
			'select delivery_date, pickup_date, delivery_attributes as d, pickup_attributes as p from orders where id = ?'
		)
		.get(id);
	return {
		deliveryDate: row?.delivery_date,
		pickupDate: row?.pickup_date,
		delivery: JSON.parse(String(row?.d)),
		pickup: JSON.parse(String(row?.p))
	};
}

test('rescheduling saves only the trip the driver changed and marks it, the other keeps its franja', async () => {
	const id = await create();
	const result = await rescheduleTrips(db, { id, pickup_time: '10:30' }, DRIVER);
	expect(result).toEqual({ ok: true, id });
	const trips = tripsOf(id);
	expect(trips.pickup).toMatchObject({ time: '10:30', driver_set: true });
	expect(trips.delivery).toMatchObject({ time: '14:00' });
	expect(trips.delivery).not.toHaveProperty('driver_set');
});

test('a blank or garbled date or time on a reschedule is refused in Spanish, never the English default', async () => {
	const id = await create();
	expect(
		await rescheduleTrips(
			db,
			{ id, delivery_date: '', pickup_date: '', delivery_time: 'x:y' },
			MANAGER
		)
	).toMatchObject({
		ok: false,
		errors: {
			delivery_date: 'Escoge la fecha de entrega',
			pickup_date: 'Escoge la fecha de recogida',
			delivery_time: 'Escribe la hora'
		}
	});
});

async function twoChairOrders() {
	const items = [{ product_id: CHAIRS, qty: 400, unit_price: 2500 }];
	const first = await create({ order_items: items });
	const later = {
		delivery_date: '2026-09-10',
		pickup_date: '2026-09-12',
		event_date: '2026-09-11'
	};
	const second = await create({ order_items: items, ...later });
	return { first, second };
}

test('moving dates onto a short stretch saves and warns «Faltan N X para esas fechas»', async () => {
	const { second } = await twoChairOrders();
	const result = await rescheduleTrips(
		db,
		{ id: second, delivery_date: String(order1043.delivery_date), delivery_time: '14:00' },
		MANAGER
	);
	expect(result).toEqual({
		ok: true,
		id: second,
		warning: 'Faltan 300 Silla Tiffany dorada para esas fechas'
	});
	expect(tripsOf(second).deliveryDate).toBe(order1043.delivery_date);
});

test('moving dates with stock to spare returns no warning', async () => {
	const { second } = await twoChairOrders();
	const result = await rescheduleTrips(
		db,
		{ id: second, delivery_date: '2026-09-09', delivery_time: '14:00' },
		MANAGER
	);
	expect(result).toEqual({ ok: true, id: second });
});

test('the detail lists what is short while CONFIRMED or PICKED, and nothing after', async () => {
	const { first, second } = await twoChairOrders();
	await rescheduleTrips(
		db,
		{ id: second, delivery_date: String(order1043.delivery_date), delivery_time: '14:00' },
		MANAGER
	);
	const short = [{ productId: CHAIRS, name: 'Silla Tiffany dorada', short: 300 }];
	expect((await detail(second)).shortages).toEqual(short);
	expect((await detail(first)).shortages).toEqual(short);
	await advanceOrder(db, { id: second, status: 'PICKED' }, MANAGER);
	expect((await detail(second)).shortages).toEqual(short);
	await cancelOrder(db, { id: first, reason: 'Ya no' }, MANAGER);
	expect((await detail(second)).shortages).toEqual([]);
});

test.each([
	['DRIVER', DRIVER],
	['MANAGER', MANAGER],
	['ADMIN', ADMIN]
] satisfies [string, Actor][])(
	'%s saves a typed time exact and marked, 8:00 over a morning franja and 2:00 p.m. over an afternoon one included',
	async (...[, actor]) => {
		const id = await create();
		await rescheduleTrips(db, { id, delivery_date: '2026-08-13', delivery_time: '09:30' }, actor);
		expect(tripsOf(id).deliveryDate).toBe('2026-08-13');
		expect(tripsOf(id).delivery).toMatchObject({ time: '09:30', driver_set: true });
		await rescheduleTrips(db, { id, pickup_time: '08:00' }, actor);
		expect(tripsOf(id).pickup).toMatchObject({ time: '08:00', driver_set: true });
		const afternoon = await create();
		await rescheduleTrips(db, { id: afternoon, delivery_time: '14:00' }, actor);
		expect(tripsOf(afternoon).delivery).toMatchObject({ time: '14:00', driver_set: true });
		expect(tripsOf(id).pickupDate).toBe('2026-08-16');
	}
);

test('an empty clock keeps a franja, with and without a date change', async () => {
	const id = await create();
	await rescheduleTrips(db, { id, delivery_date: '2026-08-13', delivery_time: null }, MANAGER);
	expect(tripsOf(id).deliveryDate).toBe('2026-08-13');
	expect(tripsOf(id).delivery).toMatchObject({ time: '14:00' });
	expect(tripsOf(id).delivery).not.toHaveProperty('driver_set');
	const result = await rescheduleTrips(db, { id, pickup_time: null }, MANAGER);
	expect(result).toMatchObject({ ok: false, message: NO_CHANGE });
});

test.each([[{}], [{ delivery_date: '2026-08-14', pickup_date: '2026-08-16' }]])(
	'saving without a change is refused with «No cambiaste nada»',
	async (fields) => {
		const id = await create();
		expect(await rescheduleTrips(db, { id, ...fields }, DRIVER)).toMatchObject({
			ok: false,
			message: NO_CHANGE
		});
		expect(
			orderEvents().filter(({ action }) => ['EDITED', 'RESCHEDULED'].includes(String(action)))
		).toHaveLength(0);
	}
);

test('the same exact time on the same date records no change, and 2:00 p.m. over the franja does', async () => {
	const id = await create();
	await rescheduleTrips(db, { id, pickup_time: '10:30' }, DRIVER);
	const again = { id, pickup_date: '2026-08-16', pickup_time: '10:30' };
	expect(await rescheduleTrips(db, again, MANAGER)).toMatchObject({ message: NO_CHANGE });
	const afternoon = await rescheduleTrips(db, { id, delivery_time: '14:00' }, MANAGER);
	expect(afternoon).toMatchObject({ ok: true });
});

test('a half-typed clock is refused on a franja and on an exact time', async () => {
	const exactId = await create();
	await rescheduleTrips(db, { id: exactId, delivery_time: '10:30' }, DRIVER);
	for (const id of [await create(), exactId]) {
		for (const half of [':15', '2:75', ':']) {
			expect(await rescheduleTrips(db, { id, delivery_time: half }, MANAGER)).toMatchObject({
				ok: false,
				errors: { delivery_time: 'Escribe la hora' }
			});
		}
	}
});

test('an exact time cannot be cleared', async () => {
	const id = await create();
	await rescheduleTrips(db, { id, pickup_time: '10:30' }, DRIVER);
	expect(
		await rescheduleTrips(db, { id, pickup_date: '2026-08-17', pickup_time: null }, DRIVER)
	).toMatchObject({ ok: false, errors: { pickup_time: 'Escribe la hora' } });
});

test.each([
	['CONFIRMED', true, true],
	['PICKED', true, true],
	['OUT_FOR_DELIVERY', false, true],
	['DELIVERED', false, true],
	['OUT_FOR_PICKUP', false, true],
	['COMPLETED', false, false]
] satisfies [OrderStatus, boolean, boolean][])(
	'a %s order lets the delivery change: %s, the pickup: %s',
	async (status, isDeliveryOpen, isPickupOpen) => {
		const id = await create({ status });
		const delivery = await rescheduleTrips(
			db,
			{ id, delivery_date: '2026-08-13', delivery_time: '09:00' },
			DRIVER
		);
		expect(delivery).toMatchObject(
			isDeliveryOpen
				? { ok: true }
				: { ok: false, message: DELIVERY_LOCKED, errors: { delivery_date: DELIVERY_LOCKED } }
		);
		const pickup = await rescheduleTrips(
			db,
			{ id, pickup_date: '2026-08-17', pickup_time: '09:00' },
			DRIVER
		);
		expect(pickup).toMatchObject(
			isPickupOpen
				? { ok: true }
				: { ok: false, message: PICKUP_LOCKED, errors: { pickup_date: PICKUP_LOCKED } }
		);
	}
);

test.each([
	['MANAGER', MANAGER, 'COMPLETED', true],
	['ADMIN', ADMIN, 'OUT_FOR_PICKUP', true],
	['MANAGER', MANAGER, 'CANCELLED', false]
] satisfies [string, Actor, OrderStatus, boolean][])(
	'%s moves either trip of a %s order: %s',
	async (...[, actor, status, isOpen]) => {
		const id = await create({ status });
		const moved = { id, delivery_date: '2026-08-13', pickup_date: '2026-08-17' };
		const result = await rescheduleTrips(db, { ...moved, delivery_time: '09:00' }, actor);
		expect(result.ok).toBe(isOpen);
	}
);

test('a pickup before the delivery is refused in both forms', async () => {
	const id = await create();
	expect(
		await rescheduleTrips(db, { id, pickup_date: '2026-08-12', pickup_time: '09:00' }, DRIVER)
	).toMatchObject({ ok: false, errors: { pickup_date: expect.any(String) } });
	expect(
		await rescheduleTrips(db, { id, delivery_date: '2026-08-20', delivery_time: '09:00' }, ADMIN)
	).toMatchObject({ ok: false, errors: { pickup_date: expect.any(String) } });
	expect(await saveAs(SALES, id, { delivery_date: '2026-08-20' })).toMatchObject({ ok: false });
});

test('Ventas edits a trip of an order en route only on the pickup; the delivery stays as it was', async () => {
	const id = await create({ status: 'OUT_FOR_DELIVERY' });
	const delivery = { ...order1043.delivery_attributes, time: '08:00' };
	expect(await saveAs(SALES, id, { delivery_date: '2026-08-13' })).toMatchObject({
		ok: false,
		errors: { delivery_date: DELIVERY_LOCKED }
	});
	expect(await saveAs(SALES, id, { delivery_attributes: delivery })).toMatchObject({
		ok: false,
		errors: { 'delivery_attributes.time': DELIVERY_LOCKED }
	});
	const pickup = {
		pickup_date: '2026-08-17',
		pickup_attributes: { ...order1043.pickup_attributes, time: '14:00' }
	};
	expect(await saveAs(SALES, id, pickup)).toMatchObject({ ok: true });
	expect(tripsOf(id).pickupDate).toBe('2026-08-17');
	expect(await saveAs(MANAGER, id, { delivery_date: '2026-08-13' })).toMatchObject({ ok: true });
	expect(tripsOf(id).deliveryDate).toBe('2026-08-13');
});

test('a Driver marks even a franja time; a save without a time is refused in Editar for every role', async () => {
	const id = await create();
	await rescheduleTrips(db, { id, pickup_date: '2026-08-17', pickup_time: '14:00' }, DRIVER);
	expect(tripsOf(id).pickup).toMatchObject({ time: '14:00', driver_set: true });
	const noTime = { pickup_attributes: { ...order1043.pickup_attributes, time: null } };
	for (const actor of [SALES, MANAGER, ADMIN]) {
		expect(await saveAs(actor, id, noTime)).toMatchObject({
			ok: false,
			errors: { 'pickup_attributes.time': expect.any(String) }
		});
	}
});

test('only Driver, Gerente and Admin reschedule', async () => {
	const id = await create();
	const input = { id, pickup_date: '2026-08-17', pickup_time: '09:00' };
	for (const actor of [SALES, WAREHOUSE]) {
		await expect(rescheduleTrips(db, input, actor)).rejects.toSatisfy(isHttpError);
	}
	await expect(rescheduleTrips(db, input, null)).rejects.toSatisfy(isHttpError);
	expect(await rescheduleTrips(db, input, ADMIN)).toMatchObject({ ok: true });
});

test('an order that does not exist is refused', async () => {
	expect(
		await rescheduleTrips(db, { id: 9999, pickup_date: '2026-08-17', pickup_time: '09:00' }, DRIVER)
	).toMatchObject({ ok: false, message: 'Ese pedido no existe' });
});

test('the reschedule shows in the timeline and the change diff', async () => {
	const id = await create();
	await rescheduleTrips(db, { id, pickup_date: '2026-08-17', pickup_time: '10:30' }, DRIVER);
	const entry = (await timeline(id)).find(({ action }) => 'RESCHEDULED' === action);
	expect(entry).toMatchObject({ actorUsername: 'driver' });
	expect((await timeline(id)).some(({ action }) => 'EDITED' === action)).toBe(false);
	expect(await getOrderChange(db, { order: id, event: entry?.id }, SALES)).toEqual([
		{ label: 'Fecha de recogida', change: '16 ago 2026 → 17 ago 2026' },
		{ label: 'Hora de recogida', change: 'Por la mañana → 10:30 a.m.' }
	]);
});

test('Despachos greys «Fechas y horas» when no trip is left, and hides it from Ventas', async () => {
	const reason = 'Ya no hay viajes por programar.';
	const open = await create({ status: 'DELIVERED' });
	expect(getDespachosAllows(await detail(open), DRIVER).reschedule).toBeNull();
	expect(getDespachosAllows(await detail(open), SALES).reschedule).toBe(
		'Tu rol no permite hacerlo'
	);
	for (const status of ['COMPLETED', 'CANCELLED'] as const) {
		const id = await create({ status });
		expect(getDespachosAllows(await detail(id), DRIVER).reschedule).toBe(reason);
	}
});

const OFF_ROAD =
	'Se registra solo con el pedido en ruta de entrega, entregado o en ruta de recogida.';
const NOT_PICKUP = 'Se registra solo con el pedido en ruta de recogida.';

function collected(id: number, fields: Record<string, string> = {}, actor: Actor = DRIVER) {
	const input = {
		order_id: String(id),
		mode: 'INSTALLMENT',
		amount: '$1.373.600',
		payment_method: 'CASH',
		movement_date: getTodaysDate(),
		...fields
	};
	return recordOrderPayment(db, input, actor);
}

function orderMovements(id: number) {
	return database
		.prepare(
			`select concept, amount, payment_method, entity_id, payee, movement_date from cash_movements
			where entity_type = 'ORDER' and entity_id = ? order by id`
		)
		.all(id);
}

test('a Pago and a Depósito are two saves, one movement each', async () => {
	const id = await create({ status: 'DELIVERED' });
	expect((await detail(id)).money.toCollect).toBe(1373600);
	expect(await collected(id, { amount: '1.173.600' })).toMatchObject({ ok: true });
	expect(await collected(id, { mode: 'SECURITY_DEPOSIT', amount: '200.000' })).toMatchObject({
		ok: true
	});
	expect(orderMovements(id)).toEqual([
		{
			concept: 'INSTALLMENT',
			amount: 1173600,
			payment_method: 'CASH',
			entity_id: id,
			payee: 'Luz Marina Restrepo',
			movement_date: getTodaysDate()
		},
		{
			concept: 'SECURITY_DEPOSIT',
			amount: 200000,
			payment_method: 'CASH',
			entity_id: id,
			payee: 'Luz Marina Restrepo',
			movement_date: getTodaysDate()
		}
	]);
	expect((await detail(id)).money.toCollect).toBe(0);
});

test('a partial Pago leaves the rest of the Saldo, a method other than Efectivo or Transferencia is refused', async () => {
	const id = await create({ status: 'OUT_FOR_DELIVERY' });
	expect(await collected(id, { amount: '500.000', payment_method: 'TRANSFER' })).toMatchObject({
		ok: true
	});
	expect(orderMovements(id)).toMatchObject([{ concept: 'INSTALLMENT', amount: 500000 }]);
	expect(await collected(id, { amount: '700.000' })).toMatchObject({
		ok: false,
		errors: { amount: 'Supera el saldo del pedido ($673.600).' }
	});
	expect(await collected(id, { amount: '673.600' })).toMatchObject({ ok: true });
	expect(await collected(id, { amount: '100.000', payment_method: 'OTHER' })).toMatchObject({
		ok: false
	});
	expect(orderMovements(id).map(({ concept, amount }) => [concept, amount])).toEqual([
		['INSTALLMENT', 500000],
		['INSTALLMENT', 673600]
	]);
});

test('a Pago above the Saldo and a missing amount are refused, writing nothing', async () => {
	const id = await create({ status: 'DELIVERED' });
	expect(await collected(id, { amount: '1.173.601' })).toMatchObject({
		ok: false,
		errors: { amount: 'Supera el saldo del pedido ($1.173.600).' }
	});
	expect(await collected(id, { amount: '' })).toMatchObject({ ok: false });
	expect(orderMovements(id)).toEqual([]);
});

test("the driver's cash from «Cobrar» lands on their Efectivo por entregar, a transfer doesn't", async () => {
	const driver = await fixture.employee({ roles: ['DRIVER'] });
	const id = await create({ status: 'DELIVERED' });
	await collected(id, { amount: '300.000' }, driver);
	await collected(id, { amount: '100.000', payment_method: 'TRANSFER' }, driver);
	const today = getTodaysDate();
	const tab = { employee_id: driver.employeeId, from: today, to: today };
	expect((await getCashStatement(db, tab, MANAGER))?.closing).toBe(300000);
});

test('«Cobrar o devolver» greys with the refusal the write returns, in Despachos and Pedidos', async () => {
	const early = await create({ status: 'CONFIRMED' });
	expect(getDespachosAllows(await detail(early), DRIVER).payment).toBe(OFF_ROAD);
	expect((await detail(early)).allows.payment).toBeNull();
	expect(await collected(early)).toMatchObject({ ok: false, message: OFF_ROAD });

	const paid = await create({ status: 'DELIVERED', deposit_amount: 0 });
	await recordPayment(paid, { amount: '1.173.600' });
	const nothing = 'Este pedido ya está pagado.';
	expect(getDespachosAllows(await detail(paid), DRIVER).payment).toBe(nothing);
	expect((await detail(paid)).allows.payment).toBe(nothing);
	expect(await collected(paid, { amount: '1.000' })).toMatchObject({ ok: false, message: nothing });

	const road = await create({ status: 'DELIVERED', deposit_amount: 0 });
	const receivableId = await bill(road);
	const billedMessage = `El pago va en la cuenta de cobro Nº ${receivableId}.`;
	expect(getDespachosAllows(await detail(road), DRIVER).payment).toBe(billedMessage);
	expect((await detail(road)).allows.payment).toBe(billedMessage);
	expect(await collected(road)).toMatchObject({ ok: false, message: billedMessage });

	const open = await create({ status: 'OUT_FOR_PICKUP' });
	expect(getDespachosAllows(await detail(open), DRIVER).payment).toBeNull();
	expect((await detail(open)).allows.payment).toBeNull();
	expect(getDespachosAllows(await detail(open), WAREHOUSE).payment).toBe(
		'Tu rol no permite hacerlo'
	);
	expect(await collected(open, {}, WAREHOUSE).catch((error: unknown) => error)).toSatisfy(
		isHttpError
	);
});

function refund(id: number, fields: Record<string, string> = {}, actor: Actor = DRIVER) {
	const input = {
		order_id: String(id),
		mode: 'REFUND',
		amount: '$200.000',
		payment_method: 'CASH',
		movement_date: getTodaysDate(),
		...fields
	};
	return recordOrderPayment(db, input, actor);
}

test('«Devolver depósito» writes one DEPOSIT_REFUND movement, for the deposit received and not yet returned', async () => {
	const id = await create({ status: 'OUT_FOR_PICKUP' });
	await recordPayment(id, { concept: 'SECURITY_DEPOSIT', amount: '200.000' });
	expect((await detail(id)).money.depositToReturn).toBe(200000);
	expect(await refund(id, { amount: '150.000', payment_method: 'TRANSFER' })).toMatchObject({
		ok: true
	});
	expect(orderMovements(id).slice(1)).toMatchObject([
		{ concept: 'DEPOSIT_REFUND', amount: -150000, payment_method: 'TRANSFER' }
	]);
	expect(await refund(id, { amount: '50.001' })).toMatchObject({
		ok: false,
		errors: { amount: 'Devuelve más del depósito recibido ($50.000).' }
	});
	expect(await refund(id, { amount: '50.000' })).toMatchObject({ ok: true });
	expect((await detail(id)).money.depositToReturn).toBe(0);
});

test('«Devolver depósito» is refused with the reason the form would give', async () => {
	const road = await create({ status: 'DELIVERED' });
	expect(await refund(road)).toMatchObject({ ok: false, message: NOT_PICKUP });

	const empty = await create({ status: 'OUT_FOR_PICKUP' });
	expect(await refund(empty)).toMatchObject({
		ok: false,
		message: 'No hay depósito por devolver.'
	});

	await recordPayment(empty, { concept: 'SECURITY_DEPOSIT', amount: '200.000' });
	expect(await refund(empty)).toMatchObject({ ok: true });
	const billed = await create({ status: 'OUT_FOR_PICKUP' });
	await bill(billed);
	expect(await refund(billed)).toMatchObject({
		ok: false,
		message: 'No hay depósito por devolver.'
	});
});

test('an empty order form refuses every required field in Spanish, telling what to do', async () => {
	const trip = {
		method: 'COMPANY_DELIVERY',
		time: null,
		address_1: '',
		address_2: '',
		carrier_id: null
	};
	const emptyForm = {
		client_name: '',
		client_phone: '',
		client_whatsapp: '',
		rental_days: null,
		order_items: [],
		event_date: '',
		delivery_date: '',
		pickup_date: '',
		delivery_attributes: trip,
		pickup_attributes: { ...trip, method: 'COMPANY_PICKUP' },
		note: ''
	};
	const result = await convertQuote(
		db,
		{ quote: await fixture.quote(), order: emptyForm, force: false },
		SALES
	);
	expect(result.ok).toBe(false);
	const errors = result.ok ? {} : result.errors;
	expect(Object.keys(errors).sort()).toEqual([
		'client_id',
		'client_name',
		'delivery_attributes.address_1',
		'delivery_attributes.time',
		'delivery_date',
		'deposit_amount',
		'event_date',
		'order_items',
		'pickup_attributes.address_1',
		'pickup_attributes.time',
		'pickup_date',
		'rental_days',
		'transport_cost'
	]);
	for (const message of Object.values(errors)) {
		expect(message).toMatch(/^(Escribe|Escoge|Agrega)/);
	}
});

function correct(id: number, status: string, by: { actor?: Actor; reason?: string } = {}) {
	return correctOrderStatus(db, { id, status, reason: by.reason }, by.actor ?? MANAGER);
}

test('only ADMIN and MANAGER correct a status; the others are refused, and the detail says so', async () => {
	const id = await create({ status: 'DELIVERED' });
	for (const actor of [SALES, WAREHOUSE, DRIVER]) {
		await expect(correct(id, 'PICKED', { actor })).rejects.toSatisfy((thrown) =>
			isHttpError(thrown, 403)
		);
		expect((await getOrderDetail(db, id, actor))?.allows.correctStatus).toBe(ROLE_REFUSED);
	}
	for (const actor of [ADMIN, MANAGER]) {
		expect((await getOrderDetail(db, id, actor))?.allows.correctStatus).toBeNull();
	}
	expect(await status(id)).toBe('DELIVERED');
});

test('a status moves to any other, back or forward, reopening a completed or a cancelled order', async () => {
	const id = await create({ status: 'COMPLETED' });
	for (const to of ['CONFIRMED', 'OUT_FOR_PICKUP', 'PICKED', 'COMPLETED', 'DELIVERED']) {
		expect(await correct(id, to, { actor: ADMIN })).toEqual({ ok: true, id });
		expect(await status(id)).toBe(to);
	}
	const cancelled = await create({ status: 'OUT_FOR_DELIVERY' });
	await cancelOrder(db, { id: cancelled, reason: 'Se equivocó' }, SALES);
	expect(await correct(cancelled, 'DELIVERED')).toEqual({ ok: true, id: cancelled });
	expect(await status(cancelled)).toBe('DELIVERED');
	expect(orderEvents().at(-1)).toEqual({
		action: 'STATUS_CORRECTED',
		before: { status: 'CANCELLED' },
		after: { status: 'DELIVERED' }
	});
});

test('an extension is corrected the same way', async () => {
	const { id } = await deliveredWithExtension();
	expect(await correct(id, 'CONFIRMED')).toEqual({ ok: true, id });
	expect(await status(id)).toBe('CONFIRMED');
});

test('a correction to the current status, to an unknown one or to a missing order is refused', async () => {
	const id = await create();
	expect(await correct(id, 'CONFIRMED')).toMatchObject({ ok: false, message: expect.any(String) });
	expect(await correct(id, 'ON_THE_MOON')).toMatchObject({
		ok: false,
		errors: { status: expect.any(String) }
	});
	expect(await correct(999, 'PICKED')).toMatchObject({ ok: false });
	expect(await status(id)).toBe('CONFIRMED');
	expect(orderEvents().filter(({ action }) => 'STATUS_CORRECTED' === action)).toHaveLength(0);
});

test('a «Motivo» is saved as a nota and in the event; without one, no nota', async () => {
	const id = await create({ status: 'DELIVERED' });
	await correct(id, 'PICKED', { actor: MANAGER });
	expect(await thread(id)).toHaveLength(0);
	await correct(id, 'DELIVERED', { reason: '  Lo marcaron por error  ' });
	expect(await thread(id)).toMatchObject([{ text: 'Lo marcaron por error' }]);
	const event = database
		.prepare("select reason from events where action = 'STATUS_CORRECTED' order by id desc")
		.get();
	expect(event).toEqual({ reason: 'Lo marcaron por error' });
});

test('a correction leaves money, stock and the other rows as they are', async () => {
	const id = await deliveredWithDeposit();
	const tables = ['cash_movements', 'incidents', 'receivables', 'payroll_runs', 'products'];
	const counts = () =>
		tables.map((table) => database.prepare(`select count(*) as n from ${table}`).get());
	const before = { counts: counts(), money: await money(id) };
	await correct(id, 'CONFIRMED');
	expect({ counts: counts(), money: await money(id) }).toEqual(before);
});

test('availability follows the corrected status at once', async () => {
	const id = await book({
		status: 'COMPLETED',
		delivery: '2026-08-14',
		pickup: '2026-08-16',
		qty: 100
	});
	const range = { delivery_date: '2026-08-15', pickup_date: '2026-08-15' };
	expect(await chairsAvailable(range)).toBe(500);
	await correct(id, 'PICKED');
	expect(await chairsAvailable(range)).toBe(400);
	await correct(id, 'COMPLETED');
	expect(await chairsAvailable(range)).toBe(500);
});

test('the separado anchor moves to a correction to PICKED', async () => {
	const id = await pickedOrder();
	await editOrder(id, 3);
	expect(await modifiedAfterStagingAt(id)).toEqual(expect.any(Number));
	await correct(id, 'PICKED', { actor: MANAGER });
	expect(await modifiedAfterStagingAt(id)).toEqual(expect.any(Number));
	await correct(id, 'CONFIRMED', { actor: MANAGER });
	await correct(id, 'PICKED', { actor: MANAGER });
	expect(await modifiedAfterStagingAt(id)).toBeNull();
});

test('Historial shows the correction with from, to and reason, to every role seeing statuses', async () => {
	const id = await create({ status: 'DELIVERED' });
	await correct(id, 'CONFIRMED', { reason: 'Lo marcaron por error' });
	for (const actor of [SALES, WAREHOUSE, DRIVER]) {
		const [entry] = await timeline(id, actor);
		expect(entry).toMatchObject({
			action: 'STATUS_CORRECTED',
			fromStatus: 'DELIVERED',
			status: 'CONFIRMED',
			reason: 'Lo marcaron por error'
		});
	}
});

test('a correction to CANCELLED is refused without the products answer', async () => {
	const id = await create();
	expect(await correct(id, 'CANCELLED')).toMatchObject({
		ok: false,
		errors: { productsLeft: 'Escoge si los productos salieron de la bodega' }
	});
	expect(await status(id)).toBe('CONFIRMED');
});

test('«Sí, salieron» cancels on its way: the detail, novedades and Despachos read it', async () => {
	const id = await create({ status: 'DELIVERED' });
	expect(await correctCancelling(id, 'yes')).toEqual({ ok: true, id });
	expect(await status(id)).toBe('CANCELLED');
	const read = await detail(id);
	expect(read.cancellation).toMatchObject({ cancelledFrom: 'OUT_FOR_DELIVERY' });
	expect(isIncidentReportable(read)).toBe(true);
	expect(getDespachosAllows(read, DRIVER).incident).toBeNull();
	expect(await reportLost(id)).toMatchObject({ ok: true });
	expect(orderEvents().at(-1)).toEqual({
		action: 'STATUS_CORRECTED',
		before: { status: 'DELIVERED' },
		after: { status: 'CANCELLED', cancelledFrom: 'OUT_FOR_DELIVERY' }
	});
});

test('«No, no salieron» cancels before going out: no return, no novedades', async () => {
	const id = await create({ status: 'DELIVERED' });
	expect(await correctCancelling(id, 'no')).toEqual({ ok: true, id });
	const read = await detail(id);
	expect(read.cancellation).toMatchObject({ cancelledFrom: 'CONFIRMED' });
	expect(isIncidentReportable(read)).toBe(false);
	expect(await reportLost(id)).toMatchObject({ ok: false });
	const [entry] = await timeline(id, SALES);
	expect(entry).toMatchObject({ fromStatus: 'DELIVERED', status: 'CANCELLED' });
});

test('a cancelled order corrected away and cancelled again reads the latest cancellation', async () => {
	const id = await create({ status: 'OUT_FOR_DELIVERY' });
	await cancelOrder(db, { id, reason: 'Se equivocó' }, SALES);
	expect((await detail(id)).cancellation).toMatchObject({ cancelledFrom: 'OUT_FOR_DELIVERY' });
	await correct(id, 'CONFIRMED');
	await correctCancelling(id, 'no');
	expect((await detail(id)).cancellation).toMatchObject({ cancelledFrom: 'CONFIRMED' });
	await correct(id, 'CONFIRMED');
	await correctCancelling(id, 'yes');
	expect((await detail(id)).cancellation).toMatchObject({ cancelledFrom: 'OUT_FOR_DELIVERY' });
});

test('the sheet warns about an extension that is not cancelled, and the correction still saves', async () => {
	const { parent, id } = await deliveredWithExtension();
	expect(hasActiveExtension((await detail(parent)).extensions)).toBe(true);
	expect(await correctCancelling(parent, 'no')).toEqual({ ok: true, id: parent });
	await correctCancelling(id, 'no');
	expect(hasActiveExtension((await detail(parent)).extensions)).toBe(false);
});

function correctCancelling(id: number, productsLeft: string) {
	return correctOrderStatus(db, { id, status: 'CANCELLED', productsLeft }, MANAGER);
}

test('drivers and Bodega see a reschedule as «Fechas cambiadas» with what changed', async () => {
	const id = await create();
	await rescheduleTrips(db, { id, pickup_date: '2026-08-17', pickup_time: '10:30' }, DRIVER);
	for (const actor of [DRIVER, WAREHOUSE]) {
		const entry = (await timeline(id, actor)).find(({ action }) => 'RESCHEDULED' === action);
		expect(entry).toBeDefined();
		const changes = await getOrderChange(db, { order: id, event: entry?.id }, actor);
		expect(changes?.map(({ label }) => label)).toEqual(['Fecha de recogida', 'Hora de recogida']);
	}
});

test('an edit that changed a date shows to drivers and Bodega as «Fechas cambiadas», date rows only', async () => {
	const id = await create();
	await updateOrder(db, { ...edited1043, id }, SALES);
	const edit = await editId(id);
	for (const actor of [DRIVER, WAREHOUSE]) {
		const entries = await timeline(id, actor);
		expect(entries.find(({ id: entry }) => entry === edit)?.action).toBe('RESCHEDULED');
		expect(await getOrderChange(db, { order: id, event: edit }, actor)).toEqual([
			{ label: 'Fecha de recogida', change: '16 ago 2026 → 17 ago 2026' }
		]);
	}
	expect((await timeline(id, SALES)).find(({ id: entry }) => entry === edit)?.action).toBe(
		'EDITED'
	);
});

test('an edit that changed no date or time stays hidden from drivers and Bodega', async () => {
	const id = await create();
	await updateOrder(db, { ...order1043, id, discount_percent: 15 }, SALES);
	const edit = await editId(id);
	for (const actor of [DRIVER, WAREHOUSE]) {
		expect((await timeline(id, actor)).map(({ action }) => action)).toEqual([]);
		expect(await getOrderChange(db, { order: id, event: edit }, actor)).toBeNull();
	}
	expect(await getOrderChange(db, { order: id, event: edit }, SALES)).not.toBeNull();
});

const FORM_SEASON = { from: '2026-12-23', to: '2027-01-18' };

test('the order form options carry the vacation seasons, and who may book in them', async () => {
	await updateVacationSeasons(db, { seasons: JSON.stringify([FORM_SEASON]) }, ADMIN);
	for (const [actor, canBook] of [
		[SALES, false],
		[MANAGER, true],
		[ADMIN, true]
	] as const) {
		expect(await getOrderFormOptions(db, actor)).toMatchObject({
			vacationSeasons: [FORM_SEASON],
			canBookVacationSeason: canBook
		});
	}
});

test('the form options say which roles can specify an exact time in Despachos', async () => {
	for (const [actor, canSpecifyExactTime] of [
		[MANAGER, true],
		[ADMIN, true],
		[SALES, false]
	] as const) {
		expect(await getOrderFormOptions(db, actor)).toMatchObject({ canSpecifyExactTime });
	}
});

const LAST_OPEN_DAY = new Date('2026-09-10T22:00:00Z');
const FIRST_FROZEN_DAY = new Date('2026-09-11T05:00:00Z');

async function billedInAugust(status: OrderStatus = 'CONFIRMED'): Promise<[number, number]> {
	return billed(status);
}

const billedChanges: [string, () => object][] = [
	['client_id', () => ({ ...jorgeAsClient() })],
	[
		'order_items.0.product_id',
		() => ({
			order_items: [...order1043.order_items].reverse()
		})
	],
	[
		'order_items.0.qty',
		() => ({
			order_items: [{ ...order1043.order_items[0], qty: 100 }, ...order1043.order_items.slice(1)]
		})
	],
	[
		'order_items.0.unit_price',
		() => ({
			order_items: [
				{ ...order1043.order_items[0], unit_price: 2000 },
				...order1043.order_items.slice(1)
			]
		})
	],
	['order_items', () => ({ order_items: [...order1043.order_items, aguardiente] })],
	['discount_percent', () => ({ discount_percent: 20 })],
	['transport_cost', () => ({ transport_cost: 1 })],
	['rental_days', () => ({ rental_days: 3 })],
	['event_date', () => ({ event_date: '2026-08-20' })]
];
const changeOf = (field: string) => billedChanges.find(([name]) => field === name)![1]();

describe.each(billedChanges.map(([field]) => field))(
	'a cuenta serviced in August, its order changing %s',
	(field) => {
		test('saves on 10 September, the last open day', async () => {
			const [id] = await billedInAugust();
			vi.setSystemTime(LAST_OPEN_DAY);
			const changed = { ...order1043, id, ...changeOf(field) };
			expect(await updateOrder(db, changed, SALES)).toEqual({
				ok: true,
				id
			});
		});

		test('is refused from 11 January for every role, the message on that field', async () => {
			const [id, receivableId] = await billedInAugust();
			vi.setSystemTime(FIRST_FROZEN_DAY);
			const message = `La cuenta de cobro Nº ${receivableId} ya está en contabilidad`;
			const before = orderRow(id);
			for (const actor of [ADMIN, MANAGER, SALES]) {
				const changed = { ...order1043, id, ...changeOf(field) };
				expect(await updateOrder(db, changed, actor), actor.username).toMatchObject({
					ok: false,
					message,
					errors: { [field]: message }
				});
			}
			expect(orderRow(id)).toEqual(before);
		});
	}
);

test('a frozen order still saves its delivery and pickup dates, addresses, observations, deposit and typed name, its billed columns identical', async () => {
	const [id] = await billedInAugust();
	vi.setSystemTime(FIRST_FROZEN_DAY);
	const before = await read(id);
	const typed = {
		delivery_date: '2026-08-19',
		pickup_date: '2026-08-21',
		client_name: 'Luz M. Restrepo',
		observations: 'Portón blanco',
		deposit_amount: 50000,
		delivery_attributes: { ...order1043.delivery_attributes, address_1: 'Carrera 70 # 1-1' },
		pickup_attributes: { ...order1043.pickup_attributes, address_1: 'Carrera 70 # 1-1' }
	};
	expect(await updateOrder(db, { ...order1043, id, ...typed }, MANAGER)).toEqual({ ok: true, id });
	const after = await read(id);
	expect(after).toMatchObject({
		eventDate: before.eventDate,
		deliveryDate: '2026-08-19',
		pickupDate: '2026-08-21',
		observations: 'Portón blanco',
		depositAmount: 50000,
		client: { name: 'Luz M. Restrepo' },
		delivery: { address_1: 'Carrera 70 # 1-1' }
	});
	const billedColumns = (order: typeof before) => [
		order.clientId,
		order.items,
		order.itemsTotal,
		order.rentalDays,
		order.discount,
		order.discountPercent,
		order.transportCost,
		order.orderTotal
	];
	expect(billedColumns(after)).toEqual(billedColumns(before));
	expect(Object.keys(orderEvents().at(-1)!.after)).not.toEqual(
		expect.arrayContaining(['order_items'])
	);
});

test("a frozen order's notes, status, extension, incident and payments still work", async () => {
	const [id, receivableId] = await billedInAugust('DELIVERED');
	vi.setSystemTime(FIRST_FROZEN_DAY);
	expect(
		await addNote(db, { subject: 'ORDER', id, text: 'Llamó el cliente' }, SALES)
	).toMatchObject({
		ok: true
	});
	expect(await reportLost(id)).toMatchObject({ ok: true });
	await recordPayment(id, { amount: '$100.000' });
	expect((await money(id)).paid).toBe(100000);
	expect(await extend(id)).toMatchObject({ ok: true });
	expect(await advanceOrder(db, { id, status: 'OUT_FOR_PICKUP' }, ADMIN)).toEqual({ ok: true, id });
	expect(receivableClient(receivableId)).toBe(LUZ_MARINA);
});

test('an order on a frozen cuenta can still be cancelled, and corrected into and out of «Cancelado»', async () => {
	const [id] = await billedInAugust();
	vi.setSystemTime(FIRST_FROZEN_DAY);
	expect(await cancelOrder(db, { id, reason: 'El cliente desistió' }, SALES)).toEqual({
		ok: true,
		id
	});
	expect((await read(id)).status).toBe('CANCELLED');
	expect(await correctOrderStatus(db, { id, status: 'CONFIRMED' }, MANAGER)).toEqual({
		ok: true,
		id
	});
	expect(
		await correctOrderStatus(db, { id, status: 'CANCELLED', productsLeft: 'no' }, MANAGER)
	).toEqual({ ok: true, id });
});

test('the freeze refusal comes before «Retire el pedido de la cuenta de cobro…»', async () => {
	const other = await create();
	vi.useFakeTimers({ toFake: ['Date'] });
	onTestFinished(() => {
		vi.useRealTimers();
	});
	vi.setSystemTime(IN_AUGUST);
	const issued = await issueReceivable(
		db,
		{ orders: [await create(), other], payment_terms: 'Contado' },
		SALES
	);
	if (!issued.ok) {
		throw new Error(issued.message);
	}
	const { id: receivableId } = issued;
	const id = Number(
		database.prepare('select id from orders where receivable_id = ? order by id').get(receivableId)
			?.id
	);
	vi.setSystemTime(FIRST_FROZEN_DAY);
	expect(await updateOrder(db, { ...order1043, id, ...jorgeAsClient() }, SALES)).toMatchObject({
		ok: false,
		message: `La cuenta de cobro Nº ${receivableId} ya está en contabilidad`,
		errors: { client_id: `La cuenta de cobro Nº ${receivableId} ya está en contabilidad` }
	});
});

test('an order on no cuenta reads neither receivables nor settings when it saves', async () => {
	const id = await create();
	const statements: string[] = [];
	const prepare = db.prepare;
	db.prepare = (sql: string) => {
		statements.push(sql);
		return prepare.call(db, sql);
	};
	onTestFinished(() => {
		db.prepare = prepare;
	});
	expect(await updateOrder(db, { ...order1043, id, rental_days: 3 }, SALES)).toEqual({
		ok: true,
		id
	});
	expect(statements.filter((sql) => /receivables|from settings/.test(sql))).toEqual([]);
});

test("the billing's service date is the latest event of the cuenta's orders, and the freeze follows it", async () => {
	const other = await create({
		event_date: '2026-10-20',
		delivery_date: '2026-10-19',
		pickup_date: '2026-10-21'
	});
	const [id, receivableId] = await billed('CONFIRMED', [other]);
	const billingOf = async () => getOrderBilling(db, await read(id), SALES);
	vi.setSystemTime(FIRST_FROZEN_DAY);
	expect(await billingOf()).toMatchObject({
		receivableId,
		serviceDate: '2026-10-20',
		lastOpenDay: '2026-11-10',
		isInAccounting: false
	});
	vi.setSystemTime(new Date('2026-11-11T05:00:00Z'));
	expect(await billingOf()).toMatchObject({ isInAccounting: true });
});

test("the order form's billing carries the service date and the freeze", async () => {
	const [id, receivableId] = await billedInAugust();
	const billingOf = async () => getOrderBilling(db, await read(id), SALES);
	vi.setSystemTime(LAST_OPEN_DAY);
	expect(await billingOf()).toEqual({
		receivableId,
		clientId: LUZ_MARINA,
		hasOtherOrders: false,
		serviceDate: '2026-08-15',
		lastOpenDay: '2026-09-10',
		isInAccounting: false
	});
	vi.setSystemTime(FIRST_FROZEN_DAY);
	expect(await billingOf()).toMatchObject({ isInAccounting: true });
});
