import { isHttpError } from '@sveltejs/kit';
import type { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { ADMIN, createFixture, DRIVER, MANAGER, SALES, WAREHOUSE } from '../db/fixture';
import { getCashBook, getMovement, getOffsetOriginal, getReceipt, recordOffset } from './cash';
import {
	cancelOrder,
	createExtension,
	getOrder,
	getOrderDetail,
	getOrderTimeline,
	MODIFIED_AFTER_STAGING_AT,
	updateOrder,
	type OrderStatus
} from './orders';
import { saveIncident } from './incidents';
import { isBillable, issueRefusal } from './order-money';
import { recordPayment } from './payments';
import { updateSystemSettings } from './settings';
import {
	getReceivableDetail,
	getReceivableEditForm,
	getReceivableIssueForm,
	getReceivablePrintout,
	getReceivablePrintoutByToken,
	issueReceivable,
	listBillableOrders,
	listReceivables,
	receivableAttributesSchema,
	recordReceivablePayment,
	updateReceivable
} from './receivables';
import { PAGE_SIZE } from '../query';

let db: D1Database;
let database: DatabaseSync;
let fixture: ReturnType<typeof createFixture>;

let POSTOBON: number;
let LUZ_MARINA: number;
let ORDER_A: number;
let ORDER_B: number;
let ORDER_C: number;

const ADDRESS = 'Calle 10 # 43-12';

type OrderSeed = {
	clientId?: number;
	status?: OrderStatus;
	total?: number;
	[field: string]: unknown;
};

async function orderFor({
	clientId = POSTOBON,
	status = 'CONFIRMED',
	total = 10000,
	...fields
}: OrderSeed = {}): Promise<number> {
	const line = { product_id: await fixture.product(), qty: 1, unit_price: total };
	return fixture.order({
		client_id: clientId,
		status,
		event_date: '2026-10-10',
		delivery_date: '2026-10-09',
		pickup_date: '2026-10-11',
		order_items: [line],
		...fields
	});
}

function issue(orders: unknown[], paymentTerms = 'Contado') {
	return issueReceivable(db, { orders, payment_terms: paymentTerms }, MANAGER);
}

async function issued(orders: number[]): Promise<number> {
	const result = await issue(orders);
	if (!result.ok) {
		throw new Error(result.message);
	}
	return result.id;
}

function edit(id: number, orders: unknown[], paymentTerms = 'Contado') {
	return updateReceivable(db, { id, orders, payment_terms: paymentTerms }, MANAGER);
}

function linkOf(orderId: number) {
	const row = database.prepare('select receivable_id from orders where id = ?').get(orderId);
	return row?.receivable_id;
}

function readReceivable(id: number) {
	return database.prepare('select * from receivables where id = ?').get(id);
}

function events(entityType: string, action?: string) {
	const rows = database
		.prepare('select * from events where entity_type = ? order by id')
		.all(entityType)
		.filter((row) => undefined === action || action === row.action);
	return rows.map((row) => ({
		...row,
		before: JSON.parse(String(row.before)),
		after: JSON.parse(String(row.after))
	}));
}

function receivableLinks() {
	return database
		.prepare(
			"select id from events where entity_type = 'ORDER' and action in ('RECEIVABLE_LINKED', 'RECEIVABLE_UNLINKED')"
		)
		.all();
}

async function cancel(orderId: number): Promise<void> {
	const result = await cancelOrder(db, { id: orderId, reason: 'El cliente canceló' }, MANAGER);
	if (!result.ok) {
		throw new Error(JSON.stringify(result));
	}
}

const REAL_DOCUMENT = { document_id: '8909039395' };

async function advance(orderId: number, amount: string, fields: Record<string, string> = {}) {
	await fixture.payment(orderId, { amount, ...fields });
}

async function detailOf(id: number) {
	const detail = await getReceivableDetail(db, id, MANAGER);
	if (null === detail) {
		throw new Error(`No receivable ${id}`);
	}
	return detail;
}

async function orderPair(
	firstFields: OrderSeed = {},
	secondFields: OrderSeed = {}
): Promise<[number, number]> {
	return [
		await orderFor({ total: 860000, ...firstFields }),
		await orderFor({ total: 500000, ...secondFields })
	];
}

async function billedPair(firstFields: OrderSeed = {}, secondFields: OrderSeed = {}) {
	const [first, second] = await orderPair(firstFields, secondFields);
	return { id: await issued([first, second]), first, second };
}

const NOVEMBER_1 = new Date('2026-11-01T15:00:00Z');

beforeEach(async () => {
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime(NOVEMBER_1);
	fixture = createFixture();
	({ db, database } = fixture);
	ORDER_A = await orderFor({
		client_id: null,
		client_name: 'Postobón S.A.',
		client_phone: '310 442 8890'
	});
	POSTOBON = (await getOrder(db, ORDER_A, MANAGER))!.clientId;
	LUZ_MARINA = await fixture.contact({ full_name: 'Luz Marina Restrepo', phone: '315 777 0020' });
	ORDER_B = await orderFor();
	ORDER_C = await orderFor();
});

afterEach(() => {
	vi.useRealTimers();
});

test('issuing links every checked order to the new cuenta and stores its fields', async () => {
	const id = await issued([ORDER_A, ORDER_B]);
	expect(linkOf(ORDER_A)).toBe(id);
	expect(linkOf(ORDER_B)).toBe(id);
	expect(linkOf(ORDER_C)).toBeNull();
	expect(readReceivable(id)).toMatchObject({
		client_id: POSTOBON,
		issue_date: '2026-11-01',
		attributes: '{"payment_terms":"Contado"}',
		created_by: 'manager',
		updated_by: 'manager'
	});
});

test("the issue date is Bogotá's: 11:30 p.m. on 30 November, already December in UTC", async () => {
	vi.setSystemTime(new Date('2026-12-01T04:30:00Z'));
	const id = await issued([ORDER_A]);
	expect(readReceivable(id)?.issue_date).toBe('2026-11-30');
});

test('an extension bills with its original', async () => {
	const line = { product_id: await fixture.product(), qty: 1, unit_price: 10000 };
	const original = await orderFor({ status: 'DELIVERED', order_items: [line] });
	const extension = await createExtension(
		db,
		{
			client_id: POSTOBON,
			client_name: 'Postobón S.A.',
			event_date: '2026-10-10',
			pickup_date: '2026-10-14',
			rental_days: 1,
			delivery_attributes: { time: '08:00', address_1: ADDRESS, method: 'COMPANY_DELIVERY' },
			pickup_attributes: { time: '08:00', address_1: ADDRESS, method: 'COMPANY_PICKUP' },
			order_items: [line],
			discount_percent: 0,
			transport_cost: 0,
			deposit_amount: 0,
			parent_order_id: original
		},
		SALES
	);
	if (!extension.ok) {
		throw new Error(JSON.stringify(extension));
	}
	const id = await issued([original, extension.id]);
	expect(linkOf(extension.id)).toBe(id);
});

test('an order checked twice joins once', async () => {
	await issued([ORDER_A, ORDER_A]);
	expect(events('ORDER', 'RECEIVABLE_LINKED')).toHaveLength(1);
});

const NOT_ELIGIBLE_ORDERS: [string, () => Promise<number>][] = [
	["that doesn't exist", async () => 9999],
	["of another client's", () => orderFor({ clientId: LUZ_MARINA })],
	['CANCELLED', () => orderFor({ status: 'CANCELLED' })]
];

const BILLABLE_STATUSES: OrderStatus[] = [
	'CONFIRMED',
	'PICKED',
	'OUT_FOR_DELIVERY',
	'DELIVERED',
	'OUT_FOR_PICKUP',
	'COMPLETED'
];

test.each(BILLABLE_STATUSES)('a %s order is billed, on issue and on edit', async (status) => {
	const first = await orderFor({ status });
	const second = await orderFor({ status });
	expect(await getReceivableIssueForm(db, first, MANAGER)).not.toBeNull();
	const id = await issued([first]);
	expect(linkOf(first)).toBe(id);
	expect(await edit(id, [first, second])).toEqual({ ok: true, id });
	expect(linkOf(second)).toBe(id);
});

test.each(NOT_ELIGIBLE_ORDERS)('issuing with an order %s is refused', async (_, seed) => {
	const result = await issue([ORDER_A, await seed()]);
	expect(result).toMatchObject({ ok: false, errors: { orders: expect.any(String) } });
	expect(linkOf(ORDER_A)).toBeNull();
	expect(events('RECEIVABLE')).toHaveLength(0);
});

test.each(NOT_ELIGIBLE_ORDERS)('editing with an order %s is refused', async (_, seed) => {
	const orderId = await seed();
	const receivable = await issued([ORDER_A]);
	expect(await edit(receivable, [ORDER_A, orderId])).toMatchObject({ ok: false });
	expect(events('RECEIVABLE')).toHaveLength(1);
});

test('a partly paid CONFIRMED order starts a cuenta, is listed and billed, on issue and on edit', async () => {
	const first = await orderFor({ total: 500000 });
	const second = await orderFor({ total: 500000 });
	await advance(first, '100.000');
	await advance(second, '200.000');
	const form = await getReceivableIssueForm(db, first, MANAGER);
	expect(form?.orders.map(({ id }) => id)).toEqual([first, ORDER_A, ORDER_B, ORDER_C, second]);
	expect(form?.orders.find(({ id }) => first === id)).toEqual({
		id: first,
		eventDate: '2026-10-10',
		orderTotal: 500000,
		isCancelled: false,
		paid: 100000,
		balance: 400000
	});
	const id = await issued([ORDER_A, first]);
	expect(linkOf(first)).toBe(id);
	expect(await edit(id, [ORDER_A, first, second])).toEqual({ ok: true, id });
	expect(linkOf(second)).toBe(id);
});

test('an order partly paid before the cuenta stays in it', async () => {
	const [first, second] = await orderPair();
	await advance(first, '100.000');
	const id = await issued([first, second]);
	expect(await edit(id, [first, second], 'A 30 días')).toEqual({ ok: true, id });
});

test('issuing starting from an order that does not exist or is CANCELLED is refused', async () => {
	const cancelled = await orderFor({ status: 'CANCELLED' });
	expect(await issue([9999, ORDER_A])).toMatchObject({ ok: false });
	expect(await issue([cancelled, ORDER_A])).toMatchObject({ ok: false });
	expect(linkOf(ORDER_A)).toBeNull();
});

test('an order already in another cuenta, billed meanwhile, is refused on issue and on edit', async () => {
	const first = await issued([ORDER_A]);
	const second = await issued([ORDER_B]);
	expect(await issue([ORDER_A, ORDER_C])).toMatchObject({ ok: false });
	expect(await edit(second, [ORDER_B, ORDER_A])).toMatchObject({ ok: false });
	expect(linkOf(ORDER_A)).toBe(first);
	expect(linkOf(ORDER_C)).toBeNull();
});

test('a cuenta always has an order: an empty checklist is refused with a message', async () => {
	expect(await issue([])).toMatchObject({ ok: false, errors: { orders: expect.any(String) } });
	const id = await issued([ORDER_A]);
	expect(await edit(id, [])).toMatchObject({ ok: false, errors: { orders: expect.any(String) } });
	expect(linkOf(ORDER_A)).toBe(id);
});

test('a blank «Forma de pago» is refused on its field', async () => {
	const errors = { payment_terms: 'Escribe la forma de pago' };
	expect(await issue([ORDER_A], '   ')).toMatchObject({ ok: false, errors });
	const id = await issued([ORDER_A]);
	expect(await edit(id, [ORDER_A], '')).toMatchObject({ ok: false, errors });
});

test('attributes hold payment_terms and no other key', () => {
	const parse = (attributes: unknown) => receivableAttributesSchema.safeParse(attributes).success;
	expect(parse({ payment_terms: 'Crédito 30 días' })).toBe(true);
	expect(parse({ payment_terms: 'Contado', total: 1 })).toBe(false);
	expect(parse({})).toBe(false);
});

test('editing adds an order and removes another, keeping number, client and issue date', async () => {
	const id = await issued([ORDER_A, ORDER_B]);
	vi.setSystemTime(new Date('2026-11-10T15:00:00Z'));
	expect(await edit(id, [ORDER_A, ORDER_C])).toEqual({ ok: true, id });
	expect(linkOf(ORDER_A)).toBe(id);
	expect(linkOf(ORDER_B)).toBeNull();
	expect(linkOf(ORDER_C)).toBe(id);
	expect(readReceivable(id)).toMatchObject({ client_id: POSTOBON, issue_date: '2026-11-01' });
});

test('an order left out of a cuenta can be billed again', async () => {
	const id = await issued([ORDER_A, ORDER_B]);
	await edit(id, [ORDER_A]);
	const second = await issued([ORDER_B]);
	expect(linkOf(ORDER_B)).toBe(second);
});

test('editing a cuenta that does not exist is refused', async () => {
	expect(await edit(9999, [ORDER_A])).toMatchObject({ ok: false });
	expect(linkOf(ORDER_A)).toBeNull();
});

function tokenOf(id: number): string {
	return String(readReceivable(id)?.public_token);
}

test('a new cuenta gets a public token that stays after orders are added or removed', async () => {
	const id = await issued([ORDER_A]);
	const token = tokenOf(id);
	expect(token).toMatch(/^[0-9a-z]{13}$/);
	await edit(id, [ORDER_A, ORDER_B]);
	expect(tokenOf(id)).toBe(token);
	await edit(id, [ORDER_B]);
	expect(tokenOf(id)).toBe(token);
	expect((await detailOf(id)).publicToken).toBe(token);
});

test('the printout by token matches the staff printout; a wrong token gives null', async () => {
	const id = await issued([ORDER_A, ORDER_B]);
	const byToken = await getReceivablePrintoutByToken(db, tokenOf(id));
	expect(byToken).toEqual(await getReceivablePrintout(db, id, MANAGER));
	expect(byToken?.id).toBe(id);
	expect(await getReceivablePrintoutByToken(db, 'zzzzzzzzzzzzz')).toBeNull();
	expect(await getReceivablePrintoutByToken(db, 'short')).toBeNull();
});

test('issuing logs CREATED with the order ids and payment_terms', async () => {
	const id = await issued([ORDER_B, ORDER_A]);
	const [created] = events('RECEIVABLE');
	expect(created).toMatchObject({ entity_id: id, action: 'CREATED', actor_username: 'manager' });
	expect(created.after).toMatchObject({
		order_ids: JSON.stringify([ORDER_A, ORDER_B]),
		attributes: '{"payment_terms":"Contado"}'
	});
});

test('each order joining logs RECEIVABLE_LINKED with the cuenta', async () => {
	const id = await issued([ORDER_A, ORDER_B]);
	expect(events('ORDER', 'RECEIVABLE_LINKED')).toMatchObject([
		{ entity_id: ORDER_A, before: { receivable_id: null }, after: { receivable_id: id } },
		{ entity_id: ORDER_B, before: { receivable_id: null }, after: { receivable_id: id } }
	]);
});

test('editing logs only what changed, and each order that joined or left', async () => {
	const id = await issued([ORDER_A, ORDER_B]);
	await edit(id, [ORDER_A, ORDER_C]);
	const edited = events('RECEIVABLE', 'EDITED');
	expect(edited).toHaveLength(1);
	expect(edited[0].before).toEqual({ order_ids: JSON.stringify([ORDER_A, ORDER_B]) });
	expect(edited[0].after).toEqual({ order_ids: JSON.stringify([ORDER_A, ORDER_C]) });
	expect(events('ORDER', 'RECEIVABLE_UNLINKED')).toMatchObject([
		{ entity_id: ORDER_B, before: { receivable_id: id }, after: { receivable_id: null } }
	]);
	const joined = events('ORDER', 'RECEIVABLE_LINKED').at(-1);
	expect(joined).toMatchObject({ entity_id: ORDER_C, after: { receivable_id: id } });
});

test('changing only «Forma de pago» logs just it and touches no order', async () => {
	const id = await issued([ORDER_A]);
	await edit(id, [ORDER_A], 'Crédito 30 días');
	const [edited] = events('RECEIVABLE', 'EDITED');
	expect(edited.before).toEqual({ 'attributes.payment_terms': 'Contado' });
	expect(edited.after).toEqual({ 'attributes.payment_terms': 'Crédito 30 días' });
	expect(receivableLinks()).toHaveLength(1);
});

test('a save with no change writes no event', async () => {
	const id = await issued([ORDER_A, ORDER_B]);
	const before = readReceivable(id);
	expect(await edit(id, [ORDER_B, ORDER_A])).toEqual({ ok: true, id });
	expect(events('RECEIVABLE')).toHaveLength(1);
	expect(receivableLinks()).toHaveLength(2);
	expect(readReceivable(id)).toEqual(before);
});

test('updated_by comes from the actor, on the cuenta and on its orders', async () => {
	const id = await issued([ORDER_A]);
	const input = { id, orders: [ORDER_B], payment_terms: 'Contado' };
	expect(await updateReceivable(db, input, ADMIN)).toEqual({ ok: true, id });
	expect(readReceivable(id)).toMatchObject({ created_by: 'manager', updated_by: 'admin' });
	const order = database.prepare('select updated_by from orders where id = ?').get(ORDER_B);
	expect(order).toEqual({ updated_by: 'admin' });
});

test('billing a PICKED order writes no ORDER EDITED and leaves it unmodified after staging', async () => {
	const picked = await orderFor({ status: 'PICKED' });
	const id = await issued([picked]);
	await edit(id, [ORDER_A]);
	expect(events('ORDER', 'EDITED')).toHaveLength(0);
	expect(events('ORDER', 'RECEIVABLE_LINKED')).toMatchObject([
		{ entity_id: picked },
		{ entity_id: ORDER_A }
	]);
	expect(events('ORDER', 'RECEIVABLE_UNLINKED')).toMatchObject([{ entity_id: picked }]);
	const row = database
		.prepare(`select ${MODIFIED_AFTER_STAGING_AT} as at from orders where id = ?`)
		.get(picked);
	expect(row).toEqual({ at: null });
});

test('the timeline names the cuenta an order joined and left, for those who see edits', async () => {
	const id = await issued([ORDER_A]);
	await edit(id, [ORDER_B]);
	const billing = async (actor: typeof MANAGER) =>
		((await getOrderTimeline(db, ORDER_A, actor)) ?? []).filter(({ action }) =>
			action.startsWith('RECEIVABLE_')
		);
	expect(await billing(MANAGER)).toMatchObject([
		{ action: 'RECEIVABLE_UNLINKED', receivableId: id },
		{ action: 'RECEIVABLE_LINKED', receivableId: id }
	]);
	expect(await billing(SALES)).toHaveLength(2);
	expect(await billing(WAREHOUSE)).toEqual([]);
	expect(await billing(DRIVER)).toEqual([]);
});

test('SALES issues and edits a cuenta; WAREHOUSE and DRIVER get a 403', async () => {
	const id = await issued([ORDER_A]);
	const input = { orders: [ORDER_B], payment_terms: 'Contado' };
	for (const actor of [WAREHOUSE, DRIVER]) {
		const attempts = [
			issueReceivable(db, input, actor),
			updateReceivable(db, { ...input, id }, actor)
		];
		for (const attempt of attempts) {
			const caught = await attempt.catch((error) => error);
			expect(isHttpError(caught, 403), actor.username).toBe(true);
		}
	}
	expect(linkOf(ORDER_B)).toBeNull();
	const own = await issueReceivable(db, input, SALES);
	expect(own).toMatchObject({ ok: true });
	expect(linkOf(ORDER_B)).toBe(own.ok ? own.id : null);
	const edited = { id, orders: [ORDER_A], payment_terms: 'Crédito 30 días' };
	expect(await updateReceivable(db, edited, SALES)).toEqual({ ok: true, id });
	expect(readReceivable(id)?.attributes).toContain('Crédito 30 días');
});

test("the balance is the orders' total less their advance and the cuenta's payment", async () => {
	const [first, second] = await orderPair();
	await advance(first, '100.000');
	const id = await issued([first, second]);
	expect(await detailOf(id)).toMatchObject({ total: 1360000, paid: 100000, balance: 1260000 });
	await paid(id, { amount: '$1.260.000' });
	expect(await detailOf(id)).toMatchObject({ total: 1360000, paid: 1360000, balance: 0 });
});

test("an offset of the payment's movement on an order reopens the cuenta's balance, and an order's refund counts", async () => {
	const [first, second] = await orderPair();
	await advance(first, '100.000');
	const id = await issued([first, second]);
	const payment = await paid(id, { amount: '$1.260.000' });
	const offset = { reverses_id: String(payment), payment_method: 'CASH' };
	await recordOffset(db, { ...offset, movement_date: '2026-11-01' }, MANAGER);
	expect((await detailOf(id)).balance).toBe(1260000);
	await fixture.paymentAs(first, MANAGER, { concept: 'INSTALLMENT_REFUND', amount: '40.000' });
	expect((await detailOf(id)).balance).toBe(1300000);
});

test('deposits and carrier payments stay out of the balance and the payments', async () => {
	const carrier = await fixture.contact({ labels: ['TRANSPORTER'] });
	const delivery = {
		time: '08:00',
		address_1: ADDRESS,
		method: 'EXTERNAL_CARRIER',
		carrier_id: carrier
	};
	const { id, first, second } = await billedPair(
		{ deposit_amount: 200000 },
		{ delivery_attributes: delivery }
	);
	await fixture.paymentAs(first, MANAGER, { concept: 'SECURITY_DEPOSIT', amount: '200.000' });
	await fixture.paymentAs(first, MANAGER, { concept: 'DEPOSIT_REFUND', amount: '200.000' });
	await fixture.paymentAs(second, MANAGER, { concept: 'CARRIER_PAYMENT', amount: '50.000' });
	expect(await detailOf(id)).toMatchObject({ paid: 0, balance: 1360000, payments: [] });
});

test("another order's payments and another cuenta's stay out", async () => {
	const { id } = await billedPair();
	const otherOrder = await orderFor({ total: 500000 });
	await advance(otherOrder, '100.000');
	const other = await issued([otherOrder]);
	await paid(other, { amount: '$400.000' });
	await advance(ORDER_C, '100.000');
	expect((await detailOf(id)).paid).toBe(0);
});

test("paying over the total leaves a negative balance, the client's credit", async () => {
	const [first, second] = await orderPair();
	await advance(first, '900.000');
	await advance(second, '510.000');
	const id = await issued([first, second]);
	expect((await detailOf(id)).balance).toBe(-50000);
});

test('the balance follows an order leaving the cuenta, its advance with it', async () => {
	const [first, second] = await orderPair();
	await advance(second, '100.000');
	const id = await issued([first, second]);
	await edit(id, [first]);
	expect(await detailOf(id)).toMatchObject({ total: 860000, paid: 0, balance: 860000 });
});

test("the payments go oldest first, each with its order, the cuenta's split across them", async () => {
	const [first, second] = await orderPair();
	await advance(first, '100.000', { movement_date: '2026-10-06' });
	const id = await issued([first, second]);
	await paid(id, { amount: '$1.260.000', movement_date: '2026-10-30' });
	const { payments } = await detailOf(id);
	expect(payments).toMatchObject([
		{ amount: 100000, movementDate: '2026-10-06', orderId: first, concept: 'INSTALLMENT' },
		{ amount: 760000, movementDate: '2026-10-30', orderId: first, concept: 'INSTALLMENT' },
		{ amount: 500000, movementDate: '2026-10-30', orderId: second, concept: 'INSTALLMENT' }
	]);
});

test('the detail carries its fields and orders, and hides an automatic document', async () => {
	const { id, first, second } = await billedPair();
	expect(await detailOf(id)).toMatchObject({
		id,
		serviceDate: '2026-10-10',
		issueDate: '2026-11-01',
		paymentTerms: 'Contado',
		client: { name: 'Postobón S.A.', phone: '573104428890', whatsapp: null, documentId: null },
		orders: [
			{ id: first, eventDate: '2026-10-10', orderTotal: 860000 },
			{ id: second, eventDate: '2026-10-10', orderTotal: 500000 }
		]
	});
	await fixture.editContact(POSTOBON, { document_id: '8909039395' });
	expect((await detailOf(id)).client.documentId).toBe('8909039395');
});

test("the detail reads the client's username live from the contact, phone or not", async () => {
	const { id } = await billedPair();
	await fixture.editContact(POSTOBON, { ...REAL_DOCUMENT, phone: '', whatsapp: 'PostobonSA' });
	expect((await detailOf(id)).client).toMatchObject({ phone: null, whatsapp: 'PostobonSA' });
});

test('the service date is the latest event date of every order, cancelled ones included', async () => {
	const first = await orderFor({ event_date: '2026-10-10' });
	const second = await orderFor({ event_date: '2026-10-25' });
	const id = await issued([first, second]);
	await cancel(second);
	expect((await detailOf(id)).serviceDate).toBe('2026-10-25');
});

test('adding a later order, removing the latest one or editing an event date moves the service date', async () => {
	const first = await orderFor({ event_date: '2026-10-10' });
	const second = await orderFor({ event_date: '2026-10-20' });
	const third = await orderFor({ event_date: '2026-10-30' });
	const id = await issued([first, second]);
	expect((await detailOf(id)).serviceDate).toBe('2026-10-20');
	await edit(id, [first, second, third]);
	expect((await detailOf(id)).serviceDate).toBe('2026-10-30');
	await edit(id, [first, second]);
	expect((await detailOf(id)).serviceDate).toBe('2026-10-20');
	database.prepare("update orders set event_date = '2026-10-02' where id = ?").run(second);
	expect((await detailOf(id)).serviceDate).toBe('2026-10-10');
});

test('the printout and the list carry the service date, not the issue date', async () => {
	const id = await issued([await orderFor({ event_date: '2026-10-25' })]);
	expect(await getReceivablePrintout(db, id, MANAGER)).toMatchObject({ serviceDate: '2026-10-25' });
	expect((await listReceivables(db, {}, MANAGER)).receivables[0]).toMatchObject({
		serviceDate: '2026-10-25'
	});
});

test('the freeze follows the month after the service date, whenever the cuenta was issued', async () => {
	const id = await issued([await orderFor({ event_date: '2026-12-20' })]);
	vi.setSystemTime(new Date('2027-01-10T22:00:00Z'));
	expect(await detailOf(id)).toMatchObject({ lastOpenDay: '2027-01-10', allows: { edit: null } });
	expect(await edit(id, [await orderFor({ event_date: '2026-12-21' })])).toMatchObject({
		ok: true
	});
	vi.setSystemTime(new Date('2027-01-11T05:00:00Z'));
	expect(await edit(id, [ORDER_A])).toMatchObject({ ok: false });
});

test('a cuenta that does not exist, or a tampered id, reads as none', async () => {
	expect(await getReceivableDetail(db, 9999, MANAGER)).toBeNull();
	expect(await getReceivableDetail(db, 'abc', MANAGER)).toBeNull();
});

test('WAREHOUSE and DRIVER get a 403 reading the detail; SALES and MANAGER pass', async () => {
	const id = await issued([ORDER_A]);
	for (const actor of [WAREHOUSE, DRIVER]) {
		const caught = await getReceivableDetail(db, id, actor).catch((error) => error);
		expect(isHttpError(caught, 403), actor.username).toBe(true);
	}
	expect((await detailOf(id)).id).toBe(id);
	expect((await getReceivableDetail(db, id, SALES))?.id).toBe(id);
});

async function listIds(input: Record<string, string> = {}): Promise<number[]> {
	return (await listReceivables(db, input, MANAGER)).receivables.map(({ id }) => id);
}

async function issuedForTwoClients() {
	const postobonOrder = await orderFor({ total: 500000 });
	const luzMarinaOrder = await orderFor({ clientId: LUZ_MARINA, total: 500000 });
	const postobon = await issued([postobonOrder]);
	const luzMarina = await issued([luzMarinaOrder]);
	return { postobon, luzMarina, postobonOrder };
}

test('the list goes newest first, with the client, date, total and balance of each', async () => {
	const postobonOrder = await orderFor({ total: 500000 });
	await advance(postobonOrder, '200.000');
	const postobon = await issued([postobonOrder]);
	const luzMarina = await issued([await orderFor({ clientId: LUZ_MARINA, total: 500000 })]);
	const page = await listReceivables(db, {}, MANAGER);
	expect(page.receivables.map(({ id }) => id)).toEqual([luzMarina, postobon]);
	expect(page.total).toBe(2);
	expect(page.receivables[1]).toEqual({
		id: postobon,
		clientName: 'Postobón S.A.',
		serviceDate: '2026-10-10',
		total: 500000,
		balance: 300000,
		isVoid: false,
		isInAccounting: false
	});
});

async function issuedOnDates(): Promise<{ october: number; september: number; twin: number }> {
	const october = await issued([await orderFor({ event_date: '2026-10-10' })]);
	const september = await issued([await orderFor({ event_date: '2026-09-20' })]);
	const twin = await issued([await orderFor({ event_date: '2026-10-10' })]);
	return { october, september, twin };
}

test('?sort=id lists by number, ascending or descending, whatever the service date', async () => {
	const { october, september, twin } = await issuedOnDates();
	expect(await listIds({ sort: 'id', direction: 'asc' })).toEqual([october, september, twin]);
	expect(await listIds({ sort: 'id', direction: 'desc' })).toEqual([twin, september, october]);
});

test('?sort=date lists by service date, ties broken by number in the same direction', async () => {
	const { october, september, twin } = await issuedOnDates();
	expect(await listIds({ sort: 'date', direction: 'asc' })).toEqual([september, october, twin]);
	expect(await listIds({ sort: 'date', direction: 'desc' })).toEqual([twin, october, september]);
});

test('Cliente, Total, Saldo and Estado sort too, and records stay when filters hide them', async () => {
	const { october } = await issuedOnDates();
	for (const sort of ['client', 'total', 'balance', 'status']) {
		expect(await listIds({ sort, direction: 'asc' })).toHaveLength(3);
		expect(await listIds({ sort, direction: 'desc' })).toHaveLength(3);
	}
	const hidden = await listReceivables(db, { from: '2001-01-01', to: '2001-01-02' }, MANAGER);
	expect(hidden).toMatchObject({ receivables: [], hasRecords: true });
	expect(october).toBeGreaterThan(0);
});

test('with no sort, or a tampered one, the list opens on the number, newest first', async () => {
	const { october, september, twin } = await issuedOnDates();
	const latestFirst = [twin, september, october];
	expect(await listIds()).toEqual(latestFirst);
	expect(await listIds({ sort: 'nonsense', direction: 'asc' })).toEqual(latestFirst);
	const tampered = await listReceivables(db, { sort: 'x', direction: 'up' }, MANAGER);
	expect(tampered.receivables.map(({ id }) => id)).toEqual(latestFirst);
	expect(tampered.filters).toEqual({ page: 1 });
	const sorted = await listReceivables(db, { sort: 'id', direction: 'desc' }, MANAGER);
	expect(sorted.filters).toMatchObject({ sort: 'id', direction: 'desc' });
});

test('each cuenta in the list says whether it is en contabilidad, by its service date and the setting', async () => {
	const { october, september } = await issuedOnDates();
	vi.setSystemTime(new Date('2026-11-05T15:00:00Z'));
	const inAccounting = async () =>
		Object.fromEntries(
			(await listReceivables(db, {}, MANAGER)).receivables.map((each) => [
				each.id,
				each.isInAccounting
			])
		);
	expect(await inAccounting()).toMatchObject({ [october]: false, [september]: true });
	await updateSystemSettings(
		db,
		{ modules: ['RECEIVABLES'], values: { RECEIVABLES_FREEZE_DAY: '3' } },
		ADMIN
	);
	expect(await inAccounting()).toMatchObject({ [october]: true, [september]: true });
});

test('?texto= finds the contact by a name in another word order, or digits of the phone', async () => {
	const { postobon, luzMarina } = await issuedForTwoClients();
	expect(await listIds({ text: 'restrepo LUZ' })).toEqual([luzMarina]);
	expect(await listIds({ text: 'postobon' })).toEqual([postobon]);
	expect(await listIds({ text: '002' })).toEqual([luzMarina]);
	expect(await listIds({ text: 'Betancur' })).toEqual([]);
});

async function issueReceivablesThrough(lastId: number): Promise<void> {
	for (let id = 0; id < lastId;) {
		id = await issued([await orderFor()]);
	}
}

test('?texto= with a number finds the cuenta with that Nº, whatever the chips; never by a billed order', async () => {
	await issueReceivablesThrough(99);
	await fixture.editContact(LUZ_MARINA, { phone: '315 100 0020' });
	const { postobon, luzMarina, postobonOrder } = await issuedForTwoClients();
	expect([postobon, luzMarina]).toEqual([100, 101]);
	expect(postobonOrder).toBeGreaterThan(101);
	expect(await listIds({ text: '100' })).toEqual([luzMarina, postobon]);
	expect(await listIds({ text: '#100' })).toEqual([postobon]);
	await paid(postobon, { amount: '$500.000' });
	expect(await listIds({ text: '#100', hasBalance: '1' })).toEqual([postobon]);
	expect(await listIds({ text: '100', hasBalance: '1' })).toEqual([luzMarina, postobon]);
	expect(await listIds({ text: String(postobonOrder) })).toEqual([]);
	expect(await listIds({ text: `#${postobonOrder + 1}` })).toEqual([]);
});

test("?texto= with letters also finds the contact's username, without the @, ignoring case", async () => {
	const { postobon } = await issuedForTwoClients();
	await fixture.editContact(POSTOBON, { ...REAL_DOCUMENT, whatsapp: 'LuzMarinaR' });
	expect(await listIds({ text: 'luzma' })).toEqual([postobon]);
	expect(await listIds({ text: '@LUZMA' })).toEqual([postobon]);
});

test('?pendiente=1 keeps a balance above 0, leaving out the paid and the credit', async () => {
	const { postobon: isPaid, luzMarina: pending } = await issuedForTwoClients();
	const overpaid = await orderFor({ total: 500000 });
	await advance(overpaid, '600.000');
	const credit = await issued([overpaid]);
	await paid(isPaid, { amount: '$500.000' });
	expect(await listIds({ hasBalance: '1' })).toEqual([pending]);
	expect(await listIds()).toEqual([credit, pending, isPaid]);
});

async function issuedOn(date: string): Promise<number> {
	vi.setSystemTime(new Date(`${date}T17:00:00Z`));
	return issued([await orderFor({ event_date: date })]);
}

test('?desde= and ?hasta= keep the cuentas serviced in the range, both days included', async () => {
	const october = await issuedOn('2026-10-31');
	const first = await issuedOn('2026-11-01');
	const middle = await issuedOn('2026-11-15');
	const last = await issuedOn('2026-11-30');
	const december = await issuedOn('2026-12-01');
	expect(await listIds({ from: '2026-11-01', to: '2026-11-30' })).toEqual([last, middle, first]);
	expect(await listIds({ from: '2026-11-15', to: '2026-11-15' })).toEqual([middle]);
	expect(await listIds({ from: '2026-11-30' })).toEqual([december, last]);
	expect(await listIds({ to: '2026-11-01' })).toEqual([first, october]);
	expect(await listIds()).toEqual([december, last, middle, first, october]);
	expect(await listIds({ from: '', to: 'ayer' })).toHaveLength(5);
});

test('the list goes by number, newest first, whatever the service date', async () => {
	const late = await issued([await orderFor({ event_date: '2026-10-20' })]);
	const early = await issued([await orderFor({ event_date: '2026-10-05' })]);
	const tie = await issued([await orderFor({ event_date: '2026-10-20' })]);
	expect(await listIds()).toEqual([tie, early, late]);
});

test('the filters combine', async () => {
	const { postobon, luzMarina } = await issuedForTwoClients();
	await paid(postobon, { amount: '$500.000' });
	expect(await listIds({ text: 'postobon', hasBalance: '1' })).toEqual([]);
	expect(await listIds({ text: 'luz', hasBalance: '1' })).toEqual([luzMarina]);
});

test('the list pages by the page size, in SQL, and a page past the last shows the last', async () => {
	for (let i = 0; i < PAGE_SIZE + 3; i++) {
		await issued([await orderFor()]);
	}
	const first = await listReceivables(db, {}, MANAGER);
	expect(first).toMatchObject({ total: PAGE_SIZE + 3, pageCount: 2, filters: { page: 1 } });
	expect(first.receivables).toHaveLength(PAGE_SIZE);
	const beyond = await listReceivables(db, { page: '9' }, MANAGER);
	expect(beyond.filters.page).toBe(2);
	expect(beyond.receivables).toHaveLength(3);
	expect((await listReceivables(db, { page: 'dos' }, MANAGER)).filters.page).toBe(1);
});

test('an empty list has one page', async () => {
	expect(await listReceivables(db, {}, MANAGER)).toMatchObject({
		receivables: [],
		total: 0,
		pageCount: 1
	});
});

test('WAREHOUSE and DRIVER get a 403 on the list; SALES reads it', async () => {
	for (const actor of [WAREHOUSE, DRIVER]) {
		const caught = await listReceivables(db, {}, actor).catch((error) => error);
		expect(isHttpError(caught, 403), actor.username).toBe(true);
	}
	expect((await listReceivables(db, {}, SALES)).receivables).toEqual([]);
});

test('the issue form lists the client eligible orders with the starting one checked', async () => {
	const priced = await orderFor({ total: 360000 });
	const delivered = await orderFor({ status: 'DELIVERED' });
	await orderFor({ clientId: LUZ_MARINA });
	await orderFor({ status: 'CANCELLED' });
	await issued([ORDER_A]);

	const form = await getReceivableIssueForm(db, String(ORDER_C), MANAGER);

	expect(form?.orders.map(({ id }) => id)).toEqual([ORDER_C, ORDER_B, priced, delivered]);
	expect(form?.originOrderId).toBe(ORDER_C);
	expect(form?.orders[2]).toMatchObject({
		id: priced,
		eventDate: '2026-10-10',
		orderTotal: 360000
	});
	expect(form?.checkedOrderIds).toEqual([ORDER_C]);
	expect(form?.paymentTerms).toBe('Contado');
	expect(form?.client.name).toBe('Postobón S.A.');
	expect(form?.client.documentId).toBeNull();
});

test('the issue form puts the origin first and gives each pedido its paid and balance, paid ones included', async () => {
	const settled = await orderFor({ total: 50000 });
	await advance(ORDER_B, '4.000');
	await advance(settled, '50.000');

	const form = await getReceivableIssueForm(db, String(settled), MANAGER);

	expect(form?.orders).toEqual([
		expect.objectContaining({ id: settled, orderTotal: 50000, paid: 50000, balance: 0 }),
		expect.objectContaining({ id: ORDER_A, paid: 0, balance: 10000 }),
		expect.objectContaining({ id: ORDER_B, paid: 4000, balance: 6000 }),
		expect.objectContaining({ id: ORDER_C, paid: 0, balance: 10000 })
	]);
	expect(form?.freezeDay).toEqual(expect.any(Number));
});

test('an order that cannot start a cuenta has no issue form', async () => {
	const cancelled = await orderFor({ status: 'CANCELLED' });
	await issued([ORDER_A]);

	for (const orderId of [ORDER_A, cancelled, 99, null, '', 'abc']) {
		expect(await getReceivableIssueForm(db, orderId, MANAGER), String(orderId)).toBeNull();
	}
});

test('the edit form checks the cuenta orders and leaves the other eligible ones unchecked', async () => {
	await issued([await orderFor()]);
	const id = await issued([ORDER_A, ORDER_B]);
	await edit(id, [ORDER_A, ORDER_B], 'Crédito 30 días');

	const form = await getReceivableEditForm(db, id, MANAGER);

	expect(form?.orders.map((order) => order.id)).toEqual([ORDER_A, ORDER_B, ORDER_C]);
	expect(form?.checkedOrderIds).toEqual([ORDER_A, ORDER_B]);
	expect(form?.paymentTerms).toBe('Crédito 30 días');
	expect(await getReceivableEditForm(db, 99, MANAGER)).toBeNull();
});

test('the edit form gives each pedido its paid and balance, with no origin', async () => {
	await advance(ORDER_A, '2.500');
	const id = await issued([ORDER_A, ORDER_B]);

	const form = await getReceivableEditForm(db, id, MANAGER);

	expect(form?.originOrderId).toBeNull();
	expect(form?.orders[0]).toMatchObject({ id: ORDER_A, paid: 2500, balance: 7500 });
	expect(form?.orders[1]).toMatchObject({ id: ORDER_B, paid: 0, balance: 10000 });
});

test('the edit form lists a cancelled order of the cuenta checked, as cancelled; one outside, never', async () => {
	await orderFor({ status: 'CANCELLED' });
	const id = await issued([ORDER_A, ORDER_B]);
	await cancel(ORDER_B);

	const form = await getReceivableEditForm(db, id, MANAGER);

	expect(form?.orders).toEqual([
		expect.objectContaining({ id: ORDER_A, isCancelled: false }),
		expect.objectContaining({ id: ORDER_B, isCancelled: true }),
		expect.objectContaining({ id: ORDER_C, isCancelled: false })
	]);
	expect(form?.checkedOrderIds).toEqual([ORDER_A, ORDER_B]);
	expect(
		(await getReceivableIssueForm(db, ORDER_C, MANAGER))?.orders.map(({ id: orderId }) => orderId)
	).toEqual([ORDER_C]);
});

test('a cancelled order of the cuenta saves checked, and can be unchecked; the last one stays', async () => {
	const id = await issued([ORDER_A, ORDER_B]);
	await cancel(ORDER_B);
	expect(await edit(id, [ORDER_A, ORDER_B], 'Crédito 30 días')).toEqual({ ok: true, id });
	expect(linkOf(ORDER_B)).toBe(id);
	expect(await edit(id, [ORDER_B])).toEqual({ ok: true, id });
	expect([linkOf(ORDER_A), linkOf(ORDER_B)]).toEqual([null, id]);
	expect(await edit(id, [])).toMatchObject({ ok: false, errors: { orders: expect.any(String) } });
	expect(linkOf(ORDER_B)).toBe(id);
	await cancel(ORDER_A);
	expect(await edit(id, [ORDER_A, ORDER_B])).toMatchObject({ ok: false });
});

test('a cancelled order adds nothing to the total or balance; its payments still count as paid', async () => {
	const [first, second] = await orderPair();
	await advance(second, '200.000');
	const id = await issued([first, second]);
	await cancel(second);
	expect(await detailOf(id)).toMatchObject({
		total: 860000,
		paid: 200000,
		balance: 860000,
		isVoid: false
	});
	expect((await detailOf(id)).orders[1]).toMatchObject({ id: second, isCancelled: true });
});

test('a cuenta whose orders are all cancelled reads «Anulada» and takes no payment', async () => {
	const { postobon: voided, luzMarina: open, postobonOrder } = await issuedForTwoClients();
	await paid(voided, { amount: '$500.000' });
	await cancel(postobonOrder);
	expect(await detailOf(voided)).toMatchObject({
		total: 0,
		paid: 500000,
		balance: 0,
		isVoid: true
	});
	const summaries = (await listReceivables(db, {}, MANAGER)).receivables;
	expect(summaries.map(({ id, isVoid }) => [id, isVoid])).toEqual([
		[open, false],
		[voided, true]
	]);
	const refused = await recordReceivablePayment(db, typedPayment(voided), MANAGER);
	expect(refused).toMatchObject({ ok: false, message: 'Esta cuenta de cobro está anulada.' });
});

test("a cuenta's detail allows its payment with the refusal the payment write gives", async () => {
	const { id, first, second } = await billedPair();
	expect((await detailOf(id)).allows).toEqual({ payment: null, edit: null });
	await paid(id);
	const settled = 'Esta cuenta de cobro ya está pagada.';
	expect((await detailOf(id)).allows).toEqual({ payment: settled, edit: null });
	expect(await recordReceivablePayment(db, typedPayment(id), MANAGER)).toMatchObject({
		message: settled
	});
	await cancel(first);
	await cancel(second);
	const voided = 'Esta cuenta de cobro está anulada.';
	expect((await detailOf(id)).allows).toEqual({ payment: voided, edit: null });
	expect(await recordReceivablePayment(db, typedPayment(id), MANAGER)).toMatchObject({
		message: voided
	});
});

test('the printout leaves a cancelled order out, and an «Anulada» cuenta prints none', async () => {
	const { id, first, second } = await billedPair();
	await cancel(second);
	expect(await getReceivablePrintout(db, id, MANAGER)).toMatchObject({
		orders: [expect.objectContaining({ id: first })],
		total: 860000,
		isVoid: false
	});
	await cancel(first);
	expect(await getReceivablePrintout(db, id, MANAGER)).toMatchObject({
		orders: [],
		total: 0,
		isVoid: true
	});
});

test('SALES reads the form; WAREHOUSE and DRIVER get a 403', async () => {
	const id = await issued([ORDER_A]);
	expect((await getReceivableIssueForm(db, ORDER_B, SALES))?.checkedOrderIds).toEqual([ORDER_B]);
	expect((await getReceivableEditForm(db, id, SALES))?.checkedOrderIds).toEqual([ORDER_A]);
	for (const actor of [WAREHOUSE, DRIVER]) {
		for (const read of [getReceivableIssueForm, getReceivableEditForm]) {
			const caught = await read(db, 1, actor).catch((error) => error);
			expect(isHttpError(caught, 403), actor.username).toBe(true);
		}
	}
});

function typedPayment(id: number, fields: Record<string, string> = {}) {
	return {
		id: String(id),
		payment_method: 'CASH',
		amount: '$1.360.000',
		movement_date: '2026-11-01',
		notes: '',
		...fields
	};
}

async function paid(id: number, fields?: Record<string, string>): Promise<number> {
	const result = await recordReceivablePayment(db, typedPayment(id, fields), MANAGER);
	if (!result.ok) {
		throw new Error(JSON.stringify(result));
	}
	return result.id;
}

function readMovement(id: number) {
	return database.prepare('select * from cash_movements where id = ?').get(id);
}

async function repriced(orderId: number, total: number) {
	const trip = { time: '08:00', address_1: ADDRESS };
	const result = await updateOrder(
		db,
		{
			id: orderId,
			client_id: POSTOBON,
			client_name: 'Postobón S.A.',
			event_date: '2026-10-10',
			delivery_date: '2026-10-09',
			pickup_date: '2026-10-11',
			rental_days: 1,
			delivery_attributes: { ...trip, method: 'COMPANY_DELIVERY' },
			pickup_attributes: { ...trip, method: 'COMPANY_PICKUP' },
			order_items: [{ product_id: await fixture.product(), qty: 1, unit_price: total }],
			transport_cost: 0,
			deposit_amount: 0
		},
		MANAGER
	);
	if (!result.ok) {
		throw new Error(JSON.stringify(result));
	}
}

type MovementRow = {
	id: number;
	amount: number;
	entity_id: number;
	receipt_number: number;
	reverses_id: number | null;
	attributes: string;
};

function movementsOf(receivableId: number) {
	const rows = database
		.prepare(
			"select * from cash_movements where json_extract(attributes, '$.receivable_id') = ? order by id"
		)
		.all(receivableId) as MovementRow[];
	return rows.map((row) => ({ ...row, attributes: JSON.parse(row.attributes) }));
}

async function balanceDueOf(orderId: number) {
	const order = await getOrderDetail(db, orderId, MANAGER);
	return order?.money.rows.find((row) => 'balance' === row.kind)?.amount;
}

test('a payment lands on each order with a Saldo, for its Saldo, tied to the cuenta, whatever concept is posted', async () => {
	const [first, second] = await orderPair();
	const third = await orderFor({ total: 300000 });
	await advance(first, '$60.000');
	await advance(third, '$300.000');
	const id = await issued([first, second, third]);
	const movementId = await paid(id, {
		concept: 'INSTALLMENT_REFUND',
		amount: '$1.300.000',
		payment_method: 'TRANSFER',
		bank_account: 'Bancolombia'
	});
	const movements = movementsOf(id);
	expect(movements).toMatchObject([
		{ entity_type: 'ORDER', entity_id: first, amount: 800000 },
		{ entity_type: 'ORDER', entity_id: second, amount: 500000 }
	]);
	expect(movements[0].id).toBe(movementId);
	for (const movement of movements) {
		expect(movement).toMatchObject({
			concept: 'INSTALLMENT',
			payment_method: 'TRANSFER',
			movement_date: '2026-11-01',
			payee: 'Postobón S.A.',
			created_by: 'manager',
			attributes: { receivable_id: id, bank_account: 'Bancolombia' }
		});
	}
	expect(movements[1].attributes.receivable_payment).toBe(
		movements[0].attributes.receivable_payment
	);
	expect(movements[1].receipt_number).toBe(movements[0].receipt_number + 1);
	expect(await Promise.all([first, second, third].map(balanceDueOf))).toEqual([0, 0, 0]);
	expect(await detailOf(id)).toMatchObject({ total: 1660000, paid: 1660000, balance: 0 });
});

test("a payment's «Nota» is a nota on each «Pago» it records; a blank one adds none", async () => {
	const noted = (await billedPair()).id;
	const blank = (await billedPair()).id;
	await paid(noted, { notes: ' Transferencia de tesorería ' });
	await paid(blank, { notes: '  ' });
	const notesOf = (receivableId: number) =>
		Promise.all(
			movementsOf(receivableId).map(
				async (movement) => (await getMovement(db, movement.id, MANAGER))?.notes
			)
		);
	const nota = [expect.objectContaining({ text: 'Transferencia de tesorería', author: 'manager' })];
	expect(await notesOf(noted)).toEqual([nota, nota]);
	expect(await notesOf(blank)).toEqual([[], []]);
});

test("two payments of one cuenta don't share their key", async () => {
	const { id, first } = await billedPair();
	const movementId = await paid(id);
	const offset = { reverses_id: String(movementId), payment_method: 'CASH' };
	await recordOffset(db, { ...offset, movement_date: '2026-11-01' }, MANAGER);
	await paid(id);
	const keys = movementsOf(id)
		.filter((movement) => first === movement.entity_id && null === movement.reverses_id)
		.map((movement) => movement.attributes.receivable_payment);
	expect(keys).toHaveLength(2);
	expect(keys[0]).not.toBe(keys[1]);
});

test('a cuenta with an order paid over its total is refused, naming the order', async () => {
	const [first, second] = await orderPair();
	await advance(second, '$500.000');
	const id = await issued([first, second]);
	await repriced(second, 400000);
	const refused = await recordReceivablePayment(
		db,
		typedPayment(id, { amount: '$860.000' }),
		MANAGER
	);
	expect(refused).toMatchObject({
		ok: false,
		message: `El pedido #${second} quedó pagado de más: corrígelo antes de pagar la cuenta.`
	});
	expect(movementsOf(id)).toEqual([]);
});

test("payee is the client's name when recorded: a later rename leaves it", async () => {
	const { id } = await billedPair();
	const movementId = await paid(id);
	await fixture.editContact(POSTOBON, { ...REAL_DOCUMENT, full_name: 'Otro nombre' });
	expect(readMovement(movementId)).toMatchObject({ payee: 'Postobón S.A.' });
});

test.each(['$600.000', '$1.410.000', ''])(
	'a cuenta is paid in full, not with %s',
	async (amount) => {
		const { id } = await billedPair();
		const result = await recordReceivablePayment(db, typedPayment(id, { amount }), MANAGER);
		expect(result).toMatchObject({ ok: false, message: expect.stringContaining('$1.360.000') });
		expect((await detailOf(id)).balance).toBe(1360000);
	}
);

test('a paid cuenta takes no more payments, until an offset opens it again', async () => {
	const { id } = await billedPair();
	const movementId = await paid(id);
	const again = await recordReceivablePayment(db, typedPayment(id), MANAGER);
	expect(again).toMatchObject({ ok: false, message: 'Esta cuenta de cobro ya está pagada.' });
	const offset = { reverses_id: String(movementId), payment_method: 'CASH' };
	await recordOffset(db, { ...offset, movement_date: '2026-11-01' }, MANAGER);
	const reopened = typedPayment(id, { amount: '$1.360.000' });
	expect(await recordReceivablePayment(db, reopened, MANAGER)).toMatchObject({ ok: true });
});

test("a payment takes the entry's checks, and a cuenta that exists", async () => {
	const { id } = await billedPair();
	const other = typedPayment(id, { payment_method: 'OTHER' });
	expect(await recordReceivablePayment(db, other, MANAGER)).toMatchObject({
		ok: false,
		errors: { other_method: 'Escribe el medio de pago' }
	});
	expect(await recordReceivablePayment(db, typedPayment(99), MANAGER)).toMatchObject({ ok: false });
});

test('a payment needs its «Fecha»; only a Manager or Admin may date it after today in Bogotá', async () => {
	const { id } = await billedPair();
	const undated = typedPayment(id, { movement_date: '' });
	expect(await recordReceivablePayment(db, undated, MANAGER)).toMatchObject({
		ok: false,
		errors: { movement_date: 'Escribe la fecha' }
	});
	const tomorrow = typedPayment(id, { movement_date: '2026-11-02' });
	expect(await recordReceivablePayment(db, tomorrow, SALES)).toMatchObject({
		ok: false,
		errors: { movement_date: 'La fecha no puede ser futura' }
	});
	expect(movementsOf(id)).toEqual([]);
	expect(await recordReceivablePayment(db, tomorrow, MANAGER)).toMatchObject({ ok: true });
});

test('SALES, MANAGER and ADMIN record a payment on a cuenta; WAREHOUSE and DRIVER get a 403', async () => {
	const { id } = await billedPair();
	for (const actor of [WAREHOUSE, DRIVER]) {
		const caught = await recordReceivablePayment(db, typedPayment(id), actor).catch(
			(error) => error
		);
		expect(isHttpError(caught, 403), actor.username).toBe(true);
	}
	expect(await recordReceivablePayment(db, typedPayment(id), ADMIN)).toMatchObject({ ok: true });
});

test('SALES records a cuenta payment with any method', async () => {
	const methods: Record<string, string>[] = [
		{ payment_method: 'CASH' },
		{ payment_method: 'TRANSFER' },
		{ payment_method: 'OTHER', other_method: 'Nequi' }
	];
	for (const fields of methods) {
		const orderId = await orderFor({ total: 1360000 });
		const id = await issued([orderId]);
		const result = await recordReceivablePayment(db, typedPayment(id, fields), SALES);
		if (!result.ok) {
			throw new Error(JSON.stringify(result));
		}
		expect(movementsOf(id), fields.payment_method).toMatchObject([
			{
				id: result.id,
				payment_method: fields.payment_method,
				entity_type: 'ORDER',
				entity_id: orderId,
				created_by: 'sales'
			}
		]);
	}
});

test("the cash book lists a cuenta's payment as one row per order, each naming the cuenta", async () => {
	const { id, first, second } = await billedPair();
	const movementId = await paid(id);
	const period = { from: '2026-11-01', to: '2026-11-30' };
	const found = await getCashBook(db, { ...period, text: 'postobón' }, MANAGER);
	expect(found.entries).toMatchObject([
		{ amount: 500000, receivableId: id, orderId: second },
		{ id: movementId, amount: 860000, receivableId: id, orderId: first }
	]);
	const own = await fixture.payment(ORDER_C);
	expect((await getMovement(db, own, MANAGER))?.receivableId).toBeNull();
});

test("a cuenta's receipt, opened on any of its payment's movements, prints them all, for the manager and SALES; never WAREHOUSE", async () => {
	const { id, first, second } = await billedPair();
	const movementId = await paid(id);
	const [payment, share] = movementsOf(id);
	const lines = [
		{ id: movementId, orderId: first, receiptNumber: payment.receipt_number, amount: 860000 },
		{ id: share.id, orderId: second, receiptNumber: share.receipt_number, amount: 500000 }
	];
	for (const actor of [MANAGER, SALES]) {
		expect(await getReceipt(db, share.id, actor), actor.username).toMatchObject({
			movement: { id: share.id, receivableId: id },
			payment: { lines, total: 1360000 }
		});
	}
	const caught = await getReceipt(db, movementId, WAREHOUSE).catch((error) => error);
	expect(isHttpError(caught, 403)).toBe(true);
});

test("the receipt of a cuenta payment's offset prints every offset of it", async () => {
	const { id } = await billedPair();
	const movementId = await paid(id);
	const correction = { reverses_id: String(movementId), payment_method: 'CASH' };
	await recordOffset(db, { ...correction, movement_date: '2026-11-01' }, MANAGER);
	const offsets = movementsOf(id).slice(2);
	expect(await getReceipt(db, offsets[1].id, MANAGER)).toMatchObject({
		payment: {
			lines: offsets.map((offset) => ({ id: offset.id, amount: offset.amount })),
			total: -1360000
		}
	});
});

test("SALES can't offset a cuenta's payment: Caja's money out stays the manager's", async () => {
	const { id } = await billedPair();
	const movementId = await paid(id);
	const offset = {
		reverses_id: String(movementId),
		payment_method: 'CASH',
		movement_date: '2026-11-01'
	};
	const caught = await recordOffset(db, offset, SALES).catch((error) => error);
	expect(isHttpError(caught, 403)).toBe(true);
});

test("correcting any movement of a cuenta's payment offsets all of them in one batch, each keeping its link", async () => {
	const { id, first, second } = await billedPair();
	await paid(id);
	const [payment, share] = movementsOf(id);
	vi.setSystemTime(new Date('2026-11-02T15:00:00Z'));
	const result = await recordOffset(
		db,
		{ reverses_id: String(share.id), payment_method: 'CASH', movement_date: '2026-11-02' },
		MANAGER
	);
	if (!result.ok) {
		throw new Error(JSON.stringify(result));
	}
	const link = { receivable_id: id, receivable_payment: payment.attributes.receivable_payment };
	const offsets = movementsOf(id).slice(2);
	expect(offsets).toMatchObject([
		{
			concept: 'INSTALLMENT',
			amount: -860000,
			payment_method: 'CASH',
			movement_date: '2026-11-02',
			entity_type: 'ORDER',
			entity_id: first,
			reverses_id: payment.id,
			attributes: link
		},
		{ amount: -500000, entity_id: second, reverses_id: share.id, attributes: link }
	]);
	expect(result.id).toBe(offsets[0].id);
	expect((await detailOf(id)).balance).toBe(1360000);
});

test("a cuenta's payment is corrected once, as a whole, and its offsets never", async () => {
	const { id } = await billedPair();
	await paid(id);
	const [payment, share] = movementsOf(id);
	const offsetOf = (movementId: number) => ({
		reverses_id: String(movementId),
		payment_method: 'CASH',
		movement_date: '2026-11-01'
	});
	expect(await getOffsetOriginal(db, share.id, MANAGER)).toMatchObject({
		id: share.id,
		paymentTotal: 1360000
	});
	await recordOffset(db, offsetOf(payment.id), MANAGER);
	const corrected = { ok: false, message: 'Ese movimiento ya tiene su movimiento contrario.' };
	expect(await recordOffset(db, offsetOf(share.id), MANAGER)).toMatchObject(corrected);
	expect(await getOffsetOriginal(db, share.id, MANAGER)).toMatchObject(corrected);
	const offset = movementsOf(id)[3];
	const isOffset = {
		ok: false,
		message: expect.stringContaining('Un movimiento contrario no se corrige')
	};
	expect(await recordOffset(db, offsetOf(offset.id), MANAGER)).toMatchObject(isOffset);
	expect(await getOffsetOriginal(db, offset.id, MANAGER)).toMatchObject(isOffset);
	expect(movementsOf(id)).toHaveLength(4);
});

test('the printout reads the client live, and each order with its lines, by number', async () => {
	const chair = await fixture.product({ name: 'Silla' });
	const lineOf = (total: number) => [{ product_id: chair, qty: 1, unit_price: total }];
	const lower = await orderFor({ order_items: lineOf(300) });
	const higher = await orderFor({ order_items: lineOf(500) });
	const id = await issued([higher, lower]);
	await fixture.editContact(POSTOBON, {
		document_id: '8909039395',
		address_1: 'Calle 52',
		address_2: 'Medellín'
	});
	const printout = await getReceivablePrintout(db, id, MANAGER);
	expect(printout?.client).toMatchObject({
		name: 'Postobón S.A.',
		documentId: '8909039395',
		address: 'Calle 52, Medellín'
	});
	expect(printout?.orders.map((order) => order.id)).toEqual([lower, higher]);
	expect(printout?.orders[0].items[0].name).toBe('Silla');
	expect(printout?.total).toBe(800);
});

test('the printout of a cuenta that does not exist is null, and WAREHOUSE is refused', async () => {
	expect(await getReceivablePrintout(db, 999, MANAGER)).toBeNull();
	expect(await getReceivablePrintout(db, 999, SALES)).toBeNull();
	await expect(getReceivablePrintout(db, 999, WAREHOUSE)).rejects.toSatisfy((thrown) =>
		isHttpError(thrown, 403)
	);
});

const ELIGIBILITY_CASES: [OrderStatus, boolean, boolean][] = [
	...BILLABLE_STATUSES.map((status): [OrderStatus, boolean, boolean] => [status, false, true]),
	...BILLABLE_STATUSES.map((status): [OrderStatus, boolean, boolean] => [status, true, false]),
	['CANCELLED', false, false]
];

test.each(ELIGIBILITY_CASES)(
	'a %s order, already billed: %s; the list, canJoin and issueRefusal agree it is billable: %s',
	async (status, isBilled, isBillableOrder) => {
		const orderId = await orderFor({ status });
		const receivableId = isBilled ? await issued([orderId]) : null;
		const refusal = issueRefusal({ status, receivableId });
		expect(isBillable({ status, receivableId })).toBe(isBillableOrder);
		expect(null === refusal).toBe(isBillableOrder);
		const offered = null !== (await getReceivableIssueForm(db, orderId, MANAGER));
		expect(offered).toBe(isBillableOrder);
	}
);

test('an issue with no order ticked is refused in Spanish', async () => {
	expect(await issueReceivable(db, { payment_terms: 'Contado' }, MANAGER)).toMatchObject({
		ok: false,
		errors: { orders: 'Marca al menos un pedido' }
	});
});

const OPEN_LAST_DAY = new Date('2026-11-10T22:00:00Z');
const FROZEN_FIRST_DAY = new Date('2026-11-11T05:00:00Z');

test('a cuenta serviced in October saves on 10 November, for every role, and is refused from the 11th', async () => {
	const id = await issued([ORDER_A, ORDER_B]);
	vi.setSystemTime(OPEN_LAST_DAY);
	for (const actor of [ADMIN, MANAGER, SALES]) {
		const input = { id, orders: [ORDER_A], payment_terms: actor.username };
		expect(await updateReceivable(db, input, actor), actor.username).toEqual({ ok: true, id });
	}
	vi.setSystemTime(FROZEN_FIRST_DAY);
	for (const actor of [ADMIN, MANAGER, SALES]) {
		const input = { id, orders: [ORDER_A, ORDER_B], payment_terms: 'Crédito' };
		expect(await updateReceivable(db, input, actor), actor.username).toMatchObject({
			ok: false,
			message: `La cuenta de cobro Nº ${id} ya está en contabilidad`
		});
	}
	expect(linkOf(ORDER_B)).toBeNull();
	expect(readReceivable(id)?.attributes).toContain('sales');
});

test("a stale form on a frozen cuenta reads that it is in contabilidad, not that an order can't join", async () => {
	const id = await issued([ORDER_A]);
	const cancelled = await orderFor({ status: 'CANCELLED' });
	vi.setSystemTime(FROZEN_FIRST_DAY);
	expect(await edit(id, [ORDER_A, cancelled])).toMatchObject({
		ok: false,
		message: `La cuenta de cobro Nº ${id} ya está en contabilidad`
	});
});

test("changing the setting moves a cuenta's freeze, in either direction", async () => {
	const id = await issued([ORDER_A]);
	vi.setSystemTime(FROZEN_FIRST_DAY);
	expect(await detailOf(id)).toMatchObject({
		lastOpenDay: '2026-11-10',
		allows: { edit: 'En contabilidad desde el 11 nov' }
	});
	await updateSystemSettings(
		db,
		{ modules: ['RECEIVABLES'], values: { RECEIVABLES_FREEZE_DAY: '15' } },
		ADMIN
	);
	expect(await detailOf(id)).toMatchObject({ lastOpenDay: '2026-11-15', allows: { edit: null } });
	expect(await edit(id, [ORDER_A])).toEqual({ ok: true, id });
	await updateSystemSettings(
		db,
		{ modules: ['RECEIVABLES'], values: { RECEIVABLES_FREEZE_DAY: '5' } },
		ADMIN
	);
	expect(await edit(id, [ORDER_A])).toMatchObject({ ok: false });
});

test("a frozen cuenta's payment is recorded as always", async () => {
	const id = await issued([ORDER_A]);
	vi.setSystemTime(FROZEN_FIRST_DAY);
	expect((await detailOf(id)).allows).toMatchObject({ payment: null });
	await paid(id, { amount: '$10.000' });
	expect(await detailOf(id)).toMatchObject({ paid: 10000, balance: 0 });
});

test('a deposit taken, charged and given back on a cuenta in contabilidad leaves it as it was, still paid whole', async () => {
	const first = await orderFor({ total: 860000, deposit_amount: 200000, status: 'OUT_FOR_PICKUP' });
	const id = await issued([first, await orderFor({ total: 500000 })]);
	const order = await getOrderDetail(db, first, MANAGER);
	const items = [{ product_id: order!.items[0].product_id, qty: 1, outcome: 'LOST' }];
	const incident = { order_id: String(first), incident_description: 'Se perdió', items };
	expect(await saveIncident(db, incident, MANAGER)).toMatchObject({ ok: true });
	vi.setSystemTime(FROZEN_FIRST_DAY);
	const before = {
		detail: await detailOf(id),
		printout: await getReceivablePrintout(db, id, SALES)
	};
	const post = (fields: object) =>
		recordPayment(
			db,
			{ pedido: String(first), payment_method: 'CASH', movement_date: '2026-11-11', ...fields },
			SALES
		);
	const charge = { mode: 'CHARGE_INCIDENT', description: 'Silla perdida' };
	for (const fields of [
		{ mode: 'SECURITY_DEPOSIT', amount: '200.000' },
		{ ...charge, fee_source: 'DEPOSIT', amount: '50.000' },
		{ ...charge, fee_source: 'NEW', amount: '30.000' },
		{ mode: 'REFUND', amount: '150.000' }
	]) {
		expect(await post(fields)).toMatchObject({ ok: true });
		expect({
			detail: await detailOf(id),
			printout: await getReceivablePrintout(db, id, SALES)
		}).toEqual(before);
	}
	await paid(id, { amount: '$1.360.000', movement_date: '2026-11-11' });
	expect(await detailOf(id)).toMatchObject({ paid: 1360000, balance: 0 });
});

test('the setting takes a whole number from 1 to 28', async () => {
	for (const value of ['0', '29', '10.5', 'x', '']) {
		const result = await updateSystemSettings(
			db,
			{ modules: ['RECEIVABLES'], values: { RECEIVABLES_FREEZE_DAY: value } },
			ADMIN
		);
		expect(result, value).toMatchObject({ ok: false });
	}
});

async function pickerIds(input: unknown = {}): Promise<number[]> {
	return (await listBillableOrders(db, input, SALES)).orders.map(({ id }) => id);
}

test('the picker lists billable pedidos of every client, newest event first, with total and Saldo', async () => {
	const early = await orderFor({ clientId: LUZ_MARINA, total: 500000, event_date: '2026-09-01' });
	await advance(early, '200.000');
	const late = await orderFor({ clientId: LUZ_MARINA, event_date: '2026-12-26' });
	const { orders, hasMore } = await listBillableOrders(db, {}, SALES);
	expect(orders.map(({ id }) => id)).toEqual([late, ORDER_C, ORDER_B, ORDER_A, early]);
	expect(hasMore).toBe(false);
	expect(orders[4]).toEqual({
		id: early,
		clientName: 'Luz Marina Restrepo',
		eventDate: '2026-09-01',
		orderTotal: 500000,
		balance: 300000
	});
});

test('the picker leaves out cancelled pedidos and those on a cuenta', async () => {
	await issued([ORDER_A]);
	await cancel(ORDER_B);
	expect(await pickerIds()).toEqual([ORDER_C]);
});

test('a paid-up pedido stays in the picker with a Saldo of 0', async () => {
	const settled = await orderFor({ total: 500000, event_date: '2026-12-01' });
	await advance(settled, '500.000');
	const { orders } = await listBillableOrders(db, {}, SALES);
	expect(orders[0]).toMatchObject({ id: settled, balance: 0 });
});

test('the picker search matches the pedido number, with or without #, or every word of the name', async () => {
	await orderFor({ clientId: LUZ_MARINA });
	expect(await pickerIds({ text: String(ORDER_B) })).toEqual([ORDER_B]);
	expect(await pickerIds({ text: `#${ORDER_C}` })).toEqual([ORDER_C]);
	expect((await pickerIds({ text: 'restrepo luz' })).length).toBe(1);
	expect((await pickerIds({ text: 'POSTOBON' })).sort()).toEqual([ORDER_A, ORDER_B, ORDER_C]);
	expect(await pickerIds({ text: 'luz postobon' })).toEqual([]);
});

test('the picker shows the 50 newest matches and says when there are more', async () => {
	for (let count = 0; count < 50; count++) {
		await orderFor({ clientId: LUZ_MARINA, event_date: '2026-11-15' });
	}
	const { orders, hasMore } = await listBillableOrders(db, {}, SALES);
	expect(orders).toHaveLength(50);
	expect(orders.every(({ clientName }) => 'Luz Marina Restrepo' === clientName)).toBe(true);
	expect(hasMore).toBe(true);
	const narrowed = await listBillableOrders(db, { text: 'postobón' }, SALES);
	expect(narrowed.orders).toHaveLength(3);
	expect(narrowed.hasMore).toBe(false);
});

test('the picker is for whoever passes the receivables policy', async () => {
	expect(await listBillableOrders(db, {}, MANAGER)).toMatchObject({ hasMore: false });
	for (const actor of [WAREHOUSE, DRIVER]) {
		const caught = await listBillableOrders(db, {}, actor).catch((error) => error);
		expect(isHttpError(caught, 403), actor.username).toBe(true);
	}
});
