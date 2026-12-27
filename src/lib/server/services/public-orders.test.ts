import { beforeEach, expect, onTestFinished, test, vi } from 'vitest';
import { createFixture, DRIVER, MANAGER, SALES } from '../db/fixture';
import { createPublicToken } from '../public-token';
import { reportIncident } from './incidents';
import { addNote } from './notes';
import { advanceOrder, getOrderDetail, getPublicToken, type OrderStatus } from './orders';
import {
	findConvertedOrderToken,
	findOrderIdByToken,
	findQuoteIdByToken,
	getClientTerms,
	getPublicOrder,
	getPublicQuote,
	getWhatsAppHref
} from './public-orders';
import { cancelQuote, getQuotePublicToken, getSourceQuoteId } from './quotes';
import { issueReceivable, recordReceivablePayment } from './receivables';
import { getSystemSettings, updateBreB, updateSystemSettings, updateTerms } from './settings';

let db: D1Database;
let fixture: ReturnType<typeof createFixture>;
let LUZ_MARINA: number;
let WILSON: number;
let TIFFANY: number;
let MESA: number;
let COPA: number;

beforeEach(async () => {
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime(new Date('2026-10-17T14:00:00Z'));
	onTestFinished(() => {
		vi.useRealTimers();
	});
	fixture = createFixture();
	({ db } = fixture);
	LUZ_MARINA = await fixture.contact({ full_name: 'Luz Marina Restrepo', phone: '310 442 8890' });
	WILSON = await fixture.contact({
		full_name: 'Wilson Muñoz',
		phone: '311 908 5512',
		labels: ['TRANSPORTER']
	});
	const stocked = { total_quantity: '500' };
	TIFFANY = await fixture.product({
		name: 'Silla Tiffany dorada',
		rental_price: '2500',
		...stocked
	});
	MESA = await fixture.product({
		name: 'Mesa redonda 10 puestos',
		rental_price: '12000',
		...stocked
	});
	COPA = await fixture.product({ name: 'Copa para vino tinto', rental_price: '900', ...stocked });
});

const address = { address_1: 'Cra 43A #18-95, El Poblado', address_2: 'Salón Social Torre Verde' };

function order1043() {
	return {
		client_id: LUZ_MARINA,
		event_date: '2026-10-17',
		delivery_date: '2026-10-16',
		pickup_date: '2026-10-18',
		rental_days: 2,
		delivery_attributes: { method: 'COMPANY_DELIVERY', time: '14:00', ...address },
		pickup_attributes: { method: 'COMPANY_PICKUP', time: '09:00', ...address },
		order_items: [
			{ product_id: TIFFANY, qty: 120, unit_price: 2500 },
			{ product_id: MESA, qty: 12, unit_price: 12000 },
			{ product_id: COPA, qty: 120, unit_price: 900 }
		],
		discount_percent: 10,
		transport_cost: 180000,
		deposit_amount: 200000
	};
}

async function create(
	status: OrderStatus = 'CONFIRMED',
	fields: object = {}
): Promise<{ id: number; token: string }> {
	const id = await fixture.order({ ...order1043(), ...fields, status });
	return { id, token: String(await getPublicToken(db, id, SALES)) };
}

async function setCompanyWhatsApp(whatsapp: string): Promise<void> {
	const values = await getSystemSettings(db, ['COMPANY'], MANAGER);
	const form = { ...values, COMPANY_WHATSAPP: whatsapp };
	expect(await updateSystemSettings(db, { modules: ['COMPANY'], values: form }, MANAGER)).toEqual({
		ok: true
	});
}

test("#1043's page: the printout's figures, and exactly the fields the client sees", async () => {
	const { id, token } = await create();
	await fixture.payment(id, {
		amount: '500.000',
		payment_method: 'TRANSFER',
		movement_date: '2026-10-10'
	});
	expect(await getPublicOrder(db, token)).toEqual({
		id,
		status: 'CONFIRMED',
		clientName: 'Luz Marina Restrepo',
		eventDate: '2026-10-17',
		rentalDays: 2,
		delivery: { method: 'COMPANY_DELIVERY', ...address },
		pickup: { method: 'COMPANY_PICKUP' },
		items: [
			{
				name: 'Silla Tiffany dorada',
				qty: 120,
				unit_price: 2500,
				line_total: 600000,
				isChargedOnce: false
			},
			{
				name: 'Mesa redonda 10 puestos',
				qty: 12,
				unit_price: 12000,
				line_total: 288000,
				isChargedOnce: false
			},
			{
				name: 'Copa para vino tinto',
				qty: 120,
				unit_price: 900,
				line_total: 216000,
				isChargedOnce: false
			}
		],
		itemsTotal: 1104000,
		discount: 110400,
		transportCost: 180000,
		orderTotal: 1173600,
		depositAmount: 200000,
		observations: null,
		depositHeld: 0,
		receivableId: null,
		money: expect.objectContaining({ rows: expect.any(Array) }),
		breB: { qr: '', key: '' }
	});
});

test('an other-product line shows its typed name, charged once', async () => {
	const aguardiente = { product_id: -1, name: 'Aguardiente', qty: 10, unit_price: 50000 };
	const { token } = await create('CONFIRMED', { order_items: [aguardiente] });
	expect((await getPublicOrder(db, token))?.items).toEqual([
		{ name: 'Aguardiente', qty: 10, unit_price: 50000, line_total: 500000, isChargedOnce: true }
	]);
});

test('a billed order reads its own Saldo, and $0 once its cuenta is paid', async () => {
	const { id, token } = await create('COMPLETED');
	const issued = await issueReceivable(db, { orders: [id], payment_terms: 'Contado' }, SALES);
	if (!issued.ok) {
		throw new Error(issued.message);
	}
	const amountOf = async (kind: string) =>
		(await getPublicOrder(db, token))?.money.rows.find((row) => kind === row.kind)?.amount;
	expect(await getPublicOrder(db, token)).toMatchObject({ receivableId: issued.id });
	expect(await amountOf('balance')).toBe(1173600);
	const payment = {
		id: String(issued.id),
		payment_method: 'CASH',
		amount: '1.173.600',
		movement_date: '2026-10-17'
	};
	expect(await recordReceivablePayment(db, payment, MANAGER)).toMatchObject({ ok: true });
	expect(await amountOf('paid')).toBe(1173600);
	expect(await amountOf('balance')).toBe(0);
});

test('the observaciones, never the carrier, trip dates, times, notas, list prices, phone, incident or payments', async () => {
	const external = { method: 'EXTERNAL_CARRIER', carrier_id: WILSON, time: '14:00', ...address };
	const { id, token } = await create('DELIVERED', {
		delivery_attributes: external,
		pickup_attributes: {
			method: 'EXTERNAL_CARRIER',
			carrier_id: WILSON,
			time: '14:00',
			address_1: 'Finca La Esperanza'
		},
		observations: 'Incluye montaje',
		note: 'Cliente difícil'
	});
	await addNote(db, { subject: 'ORDER', id, text: 'Pidió descuento' }, SALES);
	const pickup = { id, status: 'OUT_FOR_PICKUP', notes: 'Portería cerrada' };
	expect(await advanceOrder(db, pickup, DRIVER)).toMatchObject({ ok: true });
	const items = [{ product_id: TIFFANY, qty: 1, outcome: 'LOST' }];
	const incident = { order_id: id, incident_description: 'Se perdió una silla', items };
	expect(await reportIncident(db, incident, DRIVER)).toMatchObject({ ok: true });
	const order = await getPublicOrder(db, token);
	expect(order?.observations).toBe('Incluye montaje');
	const keys = JSON.stringify(order).match(/"\w+":/g) ?? [];
	for (const forbidden of [
		'carrier',
		'notes',
		'list_price',
		'client_id',
		'clientId',
		'phone',
		'whatsapp',
		'has_incident',
		'hasIncident',
		'time',
		'payments',
		'deliveryDate',
		'delivery_date',
		'pickupDate',
		'pickup_date'
	]) {
		expect(keys).not.toContain(`"${forbidden}":`);
	}
	const shown = JSON.stringify(order);
	for (const hidden of [
		'Wilson',
		'573119085512',
		'573104428890',
		'Cliente difícil',
		'Pidió descuento',
		'Portería',
		'Finca La Esperanza',
		'14:00'
	]) {
		expect(shown).not.toContain(hidden);
	}
});

test('an unknown token, an event 31 days past or an id: no page', async () => {
	expect(await getPublicOrder(db, createPublicToken())).toBeNull();
	const thirtyOneDaysAgo = await create('COMPLETED', { event_date: '2026-09-16' });
	expect(await getPublicOrder(db, thirtyOneDaysAgo.token)).toBeNull();
	const { id } = await create();
	expect(await getPublicOrder(db, String(id))).toBeNull();
	expect(await getPublicOrder(db, id)).toBeNull();
});

test('an event 30 days past and a cancelled order still open', async () => {
	const thirtyDaysAgo = await create('COMPLETED', { event_date: '2026-09-17' });
	expect(await getPublicOrder(db, thirtyDaysAgo.token)).toMatchObject({ status: 'COMPLETED' });
	expect(await getPublicOrder(db, (await create('CANCELLED')).token)).toMatchObject({
		status: 'CANCELLED'
	});
});

test("the staff's link finds any order by its token, old included, never by its id", async () => {
	const old = await create('COMPLETED', { event_date: '2026-01-10' });
	expect(await findOrderIdByToken(db, old.token)).toBe(old.id);
	expect(await findOrderIdByToken(db, createPublicToken())).toBeNull();
	expect(await findOrderIdByToken(db, String(old.id))).toBeNull();
});

async function quote(validUntil = '2026-10-31'): Promise<{ id: number; token: string }> {
	const id = await fixture.quote({
		client_id: LUZ_MARINA,
		event_date: '2026-10-17',
		valid_until: validUntil,
		rental_days: 2,
		quote_items: order1043().order_items,
		discount_percent: 10,
		transport_cost: null,
		transported_by: 'COMPANY',
		...address,
		observations: 'Incluye montaje',
		note: 'Cliente difícil'
	});
	await addNote(db, { subject: 'QUOTE', id, text: 'Pidió descuento' }, SALES);
	return { id, token: String(await getQuotePublicToken(db, id, SALES)) };
}

test('«Su cotización»: exactly the fields the client sees, no list price on a line', async () => {
	const { id, token } = await quote();
	const shown = await getPublicQuote(db, token);
	expect(shown).toEqual({
		id,
		state: 'VALID',
		createdOn: '2026-10-17',
		validUntil: '2026-10-31',
		clientName: 'Luz Marina Restrepo',
		eventDate: '2026-10-17',
		address1: address.address_1,
		address2: address.address_2,
		rentalDays: 2,
		items: [
			{
				name: 'Silla Tiffany dorada',
				qty: 120,
				unit_price: 2500,
				line_total: 600000,
				isChargedOnce: false
			},
			{
				name: 'Mesa redonda 10 puestos',
				qty: 12,
				unit_price: 12000,
				line_total: 288000,
				isChargedOnce: false
			},
			{
				name: 'Copa para vino tinto',
				qty: 120,
				unit_price: 900,
				line_total: 216000,
				isChargedOnce: false
			}
		],
		itemsTotal: 1104000,
		discount: 110400,
		transportCost: null,
		transportedBy: 'COMPANY',
		quoteTotal: 993600,
		observations: 'Incluye montaje',
		breB: { qr: '', key: '' }
	});
	expect(JSON.stringify(shown)).not.toMatch(/"(list_price|phone|clientId|client_id)":/);
});

test("an expired quote is told apart from a missing one, and the staff's link still finds it", async () => {
	const { id, token } = await quote('2026-10-20');
	vi.setSystemTime(new Date('2026-10-21T14:00:00Z'));
	expect(await getPublicQuote(db, token)).toEqual({
		missing: 'expired',
		id,
		validUntil: '2026-10-20'
	});
	expect(await findQuoteIdByToken(db, token)).toBe(id);
	expect(await findConvertedOrderToken(db, token)).toBeNull();
});

test('a cancelled quote still has its page, with its state, also past its validity', async () => {
	const { id, token } = await quote('2026-10-20');
	await cancelQuote(db, { id }, SALES);
	expect(await getPublicQuote(db, token)).toMatchObject({ state: 'CANCELLED' });
	vi.setSystemTime(new Date('2026-10-21T14:00:00Z'));
	expect(await getPublicQuote(db, token)).toMatchObject({ state: 'CANCELLED' });
});

test('a cancelled quote is not mistaken for a converted one', async () => {
	const { id, token } = await quote();
	await cancelQuote(db, { id }, SALES);
	expect(await findConvertedOrderToken(db, token)).toBeNull();
});

test('an unknown token or an id: no quote page', async () => {
	expect(await getPublicQuote(db, createPublicToken())).toBeNull();
	const { id } = await quote();
	expect(await getPublicQuote(db, String(id))).toBeNull();
	expect(await findQuoteIdByToken(db, String(id))).toBeNull();
	expect(await findQuoteIdByToken(db, createPublicToken())).toBeNull();
});

test("a converted quote's link leads to its order's, and the staff's to the quote", async () => {
	const { id: orderId, token: orderToken } = await create();
	const quoteId = Number(await getSourceQuoteId(db, orderId, SALES));
	const token = String(await getQuotePublicToken(db, quoteId, SALES));
	expect(await getPublicQuote(db, token)).toBeNull();
	expect(await findConvertedOrderToken(db, token)).toBe(orderToken);
	expect(await findQuoteIdByToken(db, token)).toBe(quoteId);
});

test("the WhatsApp link: the company's number, its text encoded", async () => {
	await setCompanyWhatsApp('573105550142');
	const href = new URL(String(await getWhatsAppHref(db, 'Hola. ¿Y mi pedido #1043?')));
	expect(`${href.origin}${href.pathname}`).toBe('https://wa.me/573105550142');
	expect(href.searchParams.get('text')).toBe('Hola. ¿Y mi pedido #1043?');
	expect(href.search).toBe(`?text=${encodeURIComponent('Hola. ¿Y mi pedido #1043?')}`);
});

test('the terms as stored, empty while there are none', async () => {
	expect(await getClientTerms(db)).toBe('');
	const terms = { text: '## Depósito\n\nSe devuelve al recoger.' };
	expect(await updateTerms(db, terms, MANAGER)).toEqual({ ok: true });
	expect(await getClientTerms(db)).toBe('## Depósito\n\nSe devuelve al recoger.');
});

test('the client sees «Cobrado por novedades», kept from the deposit, apart from Pagado and Saldo', async () => {
	const { id, token } = await create('OUT_FOR_PICKUP');
	await fixture.payment(id, { amount: '500.000' });
	await fixture.payment(id, { concept: 'SECURITY_DEPOSIT', amount: '200.000' });
	const items = [{ product_id: COPA, qty: 10, outcome: 'LOST' }];
	const incident = { order_id: id, incident_description: 'Copas rotas', items };
	expect(await reportIncident(db, incident, DRIVER)).toMatchObject({ ok: true });
	await fixture.payment(id, {
		concept: 'DAMAGE_CHARGE',
		amount: '150.000',
		fee_source: 'DEPOSIT',
		description: 'Copas rotas'
	});
	const order = await getPublicOrder(db, token);
	expect(order?.depositHeld).toBe(50000);
	expect(order?.money.rows.map((row) => [row.label, row.amount])).toEqual([
		['Total', 1173600],
		['Pagado', 500000],
		['Saldo', 673600],
		['Cobrado por novedades', 150000],
		['Depósito de garantía acordado', 200000],
		['Depósito de garantía recibido', 50000]
	]);
});

test("the client's page and the staff's detail read the same money statement", async () => {
	const { id, token } = await create('OUT_FOR_PICKUP');
	await fixture.payment(id, { amount: '500.000' });
	await fixture.payment(id, { concept: 'SECURITY_DEPOSIT', amount: '200.000' });
	const issued = await issueReceivable(db, { orders: [id], payment_terms: 'Contado' }, SALES);
	expect(issued).toMatchObject({ ok: true });
	const publicMoney = (await getPublicOrder(db, token))?.money;
	expect(publicMoney?.rows.map((row) => [row.label, row.amount])).toEqual([
		['Total', 1173600],
		['Pagado', 500000],
		['Saldo', 673600],
		[`Cuenta de cobro Nº ${issued.ok ? issued.id : 0}`, null],
		['Depósito de garantía acordado', 200000],
		['Depósito de garantía recibido', 200000]
	]);
	const staffMoney = (await getOrderDetail(db, id, SALES))?.money;
	expect(staffMoney?.rows.slice(-2).map((row) => row.label)).toEqual([
		'Depósito acordado',
		'Depósito recibido'
	]);
	expect(staffMoney?.rows.map((row) => row.amount)).toEqual(
		publicMoney?.rows.map((row) => row.amount)
	);
});

test('both reads return the current Bre-B settings, so a change shows on a link already sent', async () => {
	const order = await create();
	const { token } = await quote();
	const qr = `data:image/png;base64,${Buffer.from('png').toString('base64')}`;
	expect(await updateBreB(db, { qr, key: '@consuelo' }, MANAGER)).toEqual({ ok: true });
	expect((await getPublicOrder(db, order.token))?.breB).toEqual({ qr, key: '@consuelo' });
	expect(await getPublicQuote(db, token)).toMatchObject({ breB: { qr, key: '@consuelo' } });
	await updateBreB(db, { qr: '', key: '' }, MANAGER);
	expect((await getPublicOrder(db, order.token))?.breB).toEqual({ qr: '', key: '' });
});
