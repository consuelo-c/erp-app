import { isHttpError } from '@sveltejs/kit';
import type { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, expect, onTestFinished, test, vi } from 'vitest';
import { ADMIN, createFixture, DRIVER, MANAGER, SALES, WAREHOUSE } from '../db/fixture';
import { addDays } from '#lib/datetime.ts';
import { POLICIES } from '#lib/roles.ts';
import { messageRefusal } from '../result';
import { addNote } from './notes';
import { cancelOrder, convertQuote, getOrder } from './orders';
import {
	cancelQuote,
	createQuote,
	getConvertibleQuote,
	getQuoteConversion,
	getQuoteAvailability,
	getQuoteFormOptions,
	getQuotePrintout,
	getQuote,
	getQuoteChange,
	getQuoteDetail,
	getQuoteDuplicate,
	getQuotePublicToken,
	getQuoteTimeline,
	getSourceQuoteId,
	listQuotes,
	quoteAttributesSchema,
	updateQuote,
	type QuoteAllows,
	type QuoteDraft
} from './quotes';
import { getSystemSettings, updateSystemSettings, updateVacationSeasons } from './settings';
import { PAGE_SIZE } from '../query';

let db: D1Database;
let database: DatabaseSync;
let fixture: ReturnType<typeof createFixture>;
let POSTOBON: number;
let LUZ_MARINA: number;
let TIFFANY: number;
let ROUND_TABLE: number;
let WINE_GLASS: number;
let RIMAX: number;
let quote1043: ReturnType<typeof designBrief>;

const NOVEMBER_1 = new Date('2026-11-01T15:00:00Z');

beforeEach(async () => {
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime(NOVEMBER_1);
	fixture = createFixture();
	({ db, database } = fixture);
	POSTOBON = await fixture.contact({ full_name: 'Postobón S.A.', phone: '576045765100' });
	LUZ_MARINA = await fixture.contact({ full_name: 'Luz Marina Restrepo', phone: '573104428890' });
	TIFFANY = await fixture.product({
		name: 'Silla Tiffany dorada',
		rental_price: '2500',
		total_quantity: '500'
	});
	ROUND_TABLE = await fixture.product({
		name: 'Mesa redonda 10 puestos',
		rental_price: '12000',
		total_quantity: '500'
	});
	WINE_GLASS = await fixture.product({
		name: 'Copa para vino tinto',
		rental_price: '900',
		total_quantity: '500'
	});
	RIMAX = await fixture.product({
		name: 'Silla Rimax',
		rental_price: '1500',
		total_quantity: '500',
		active: 'off'
	});
	quote1043 = designBrief();
});

afterEach(() => {
	vi.useRealTimers();
});

function designBrief() {
	return {
		client_id: LUZ_MARINA,
		client_name: 'Luz Marina Restrepo',
		event_date: '2026-12-12',
		valid_until: '2026-12-01',
		rental_days: 2,
		quote_items: [
			{ product_id: TIFFANY, qty: 120, unit_price: 2500 },
			{ product_id: ROUND_TABLE, qty: 12, unit_price: 12000 },
			{ product_id: WINE_GLASS, qty: 120, unit_price: 900 }
		],
		discount_percent: 10,
		transport_cost: 180000,
		transported_by: 'COMPANY',
		address_1: 'Cra 43A #18-95, El Poblado',
		address_2: 'Salón Social Torre Verde, piso 2',
		observations: 'Precios incluyen montaje y desmontaje'
	};
}

async function read(id: number) {
	const quote = await getQuote(db, id, SALES);
	if (null === quote) {
		throw new Error(`Quote ${id} not found`);
	}
	return quote;
}

function quoteEvents() {
	return database
		.prepare("select action, before, after from events where entity_type = 'QUOTE' order by id")
		.all()
		.map((event) => ({
			action: event.action,
			before: null === event.before ? null : JSON.parse(String(event.before)),
			after: JSON.parse(String(event.after))
		}));
}

function errorsOf(result: Awaited<ReturnType<typeof createQuote>>) {
	return result.ok ? {} : result.errors;
}

test('attributes take the event address and the observaciones, every key optional, and nothing else', () => {
	const accepts = (attributes: unknown) => quoteAttributesSchema.safeParse(attributes).success;
	const terms = { transported_by: 'COMPANY', valid_until: '2026-12-01' };
	expect(accepts(terms)).toBe(true);
	expect(accepts({ ...terms, observations: 'Precios incluyen montaje y desmontaje' })).toBe(true);
	expect(accepts({ ...terms, address_1: 'Hacienda Fizebad, km 38 vía Las Palmas' })).toBe(true);
	expect(
		accepts({
			...terms,
			address_1: 'Hacienda Fizebad, km 38 vía Las Palmas',
			address_2: 'Salón principal'
		})
	).toBe(true);
	expect(accepts({ ...terms, address_2: 'Salón principal' })).toBe(false);
	expect(accepts({ ...terms, observations: 'x', status: 'REJECTED' })).toBe(false);
});

test('attributes need who transports and the validity, and only a cancelled quote has cancelled_at', () => {
	const accepts = (attributes: unknown) => quoteAttributesSchema.safeParse(attributes).success;
	const terms = { transported_by: 'CLIENT', valid_until: '2026-12-01' };
	expect(accepts({})).toBe(false);
	expect(accepts({ valid_until: terms.valid_until })).toBe(false);
	expect(accepts({ transported_by: terms.transported_by })).toBe(false);
	expect(accepts({ ...terms, transported_by: 'EXTERNAL_CARRIER' })).toBe(false);
	expect(accepts({ ...terms, valid_until: 'soon' })).toBe(false);
	expect(accepts(terms)).toBe(true);
	expect(accepts({ ...terms, cancelled_at: 1793545200 })).toBe(true);
	expect(accepts({ ...terms, cancelled_at: 'yesterday' })).toBe(false);
	expect(accepts({ notes: 'Precios incluyen montaje' })).toBe(false);
	expect(accepts({ observations: '' })).toBe(false);
});

test("#1043's lines total $1.173.600 at 10 % off, worked out by the service, ignoring any total sent", async () => {
	const id = await fixture.quote({ ...quote1043, items_total: 1, quote_total: 1 });
	expect(await read(id)).toMatchObject({
		state: 'VALID',
		orderId: null,
		client: { name: 'Luz Marina Restrepo', phone: '573104428890' },
		itemsTotal: 1104000,
		discount: 110400,
		discountPercent: 10,
		transportCost: 180000,
		quoteTotal: 1173600,
		address1: 'Cra 43A #18-95, El Poblado',
		observations: 'Precios incluyen montaje y desmontaje'
	});
	const items = (await read(id)).items;
	expect(items.map((item) => [item.name, item.list_price, item.line_total])).toEqual([
		['Silla Tiffany dorada', 2500, 600000],
		['Mesa redonda 10 puestos', 12000, 288000],
		['Copa para vino tinto', 900, 216000]
	]);
});

test('transport left empty is «por acordar», NULL and out of the total; 0 is a real $0', async () => {
	const open = await read(await fixture.quote({ ...quote1043, transport_cost: null }));
	expect([open.transportCost, open.quoteTotal]).toEqual([null, 1104000 - 110400]);
	const omitted = { ...quote1043 } as Partial<typeof quote1043>;
	delete omitted.transport_cost;
	expect((await read(await fixture.quote(omitted))).transportCost).toBeNull();
	const free = await read(await fixture.quote({ ...quote1043, transport_cost: 0 }));
	expect([free.transportCost, free.quoteTotal]).toEqual([0, 993600]);
	const stored = database.prepare('select transport_cost from quotes order by id').all();
	expect(stored.map((row) => row.transport_cost)).toEqual([null, null, 0]);
});

test('lines follow the order rules: none, a repeated product or an inactive one is refused', async () => {
	const line = { product_id: TIFFANY, qty: 10, unit_price: 2500 };
	const refused = [
		{ quote_items: [] },
		{ quote_items: [line, { ...line, qty: 5 }] },
		{ quote_items: [line, { product_id: RIMAX, qty: 10, unit_price: 1500 }] },
		{ quote_items: [{ ...line, qty: 0 }] },
		{ quote_items: [{ ...line, unit_price: 2500.5 }] }
	];
	const errors = await Promise.all(
		refused.map(async (change) =>
			errorsOf(await createQuote(db, { ...quote1043, discount_percent: 0, ...change }, SALES))
		)
	);
	expect(errors).toEqual([
		{ quote_items: 'Agrega al menos un producto' },
		{ quote_items: 'Ese producto ya está en otra línea: cambia su cantidad' },
		{ 'quote_items.1.product_id': 'Ese producto no existe o está inactivo' },
		{ 'quote_items.0.qty': 'La cantidad es al menos 1' },
		{ 'quote_items.0.unit_price': expect.any(String) }
	]);
	expect(database.prepare('select count(*) as count from quotes').get()).toEqual({ count: 0 });
});

test('a discount over 100 %, negative or not whole, or a negative transport, fails on its field', async () => {
	const refused = [
		{ discount_percent: 101 },
		{ discount_percent: -1 },
		{ discount_percent: 10.5 },
		{ transport_cost: -1 }
	];
	const errors = await Promise.all(
		refused.map(async (change) =>
			errorsOf(await createQuote(db, { ...quote1043, ...change }, SALES))
		)
	);
	expect(errors).toEqual([
		{ discount_percent: 'Es máximo el 100 %' },
		{ discount_percent: 'No puede ser negativo' },
		{ discount_percent: 'Escribe el descuento como un porcentaje entero' },
		{ transport_cost: 'No puede ser negativo' }
	]);
	const whole = await read(await fixture.quote({ ...quote1043, discount_percent: 100 }));
	expect([whole.discount, whole.quoteTotal]).toEqual([1104000, 180000]);
});

test("editing the lines or the rental days recalculates the discount's pesos from its percentage", async () => {
	const id = await fixture.quote(quote1043);
	await updateQuote(db, { ...quote1043, id, rental_days: 3 }, SALES);
	expect(await read(id)).toMatchObject({ itemsTotal: 1656000, discount: 165600 });
	const lines = [{ product_id: TIFFANY, qty: 1, unit_price: 61727 }];
	await updateQuote(db, { ...quote1043, id, quote_items: lines }, SALES);
	expect(await read(id)).toMatchObject({ discount: 12345, quoteTotal: 291109 });
});

test('rental days are a whole number of at least 1', async () => {
	for (const rentalDays of [0, 1.5]) {
		const input = { ...quote1043, rental_days: rentalDays, discount_percent: 0 };
		const result = await createQuote(db, input, SALES);
		expect(Object.keys(errorsOf(result))).toEqual(['rental_days']);
	}
});

test('«Lugar del evento» is optional; a second line needs the first', async () => {
	const bare = {
		...quote1043,
		address_1: '',
		address_2: '',
		observations: '',
		discount_percent: 0
	};
	const quote = await read(await fixture.quote(bare));
	expect([quote.address1, quote.address2, quote.observations]).toEqual([null, null, null]);
	expect(database.prepare('select attributes from quotes').get()).toEqual({
		attributes: '{"transported_by":"COMPANY","valid_until":"2026-12-01"}'
	});
	const result = await createQuote(db, { ...bare, address_2: 'Salón principal' }, SALES);
	expect(errorsOf(result)).toEqual({ address_1: 'Escribe la primera línea de la dirección' });
});

test('with the clock on 1 November 2026 and the key at 30, a new quote is valid until 1 December', async () => {
	expect(await getQuoteFormOptions(db, SALES)).toMatchObject({
		validUntil: '2026-12-01',
		validityDays: 30
	});
	const values = await getSystemSettings(db, ['QUOTES'], MANAGER);
	const fifteen = { ...values, QUOTES_VALIDITY_DAYS: '15' };
	expect(await updateSystemSettings(db, { modules: ['QUOTES'], values: fifteen }, MANAGER)).toEqual(
		{
			ok: true
		}
	);
	expect((await getQuoteFormOptions(db, SALES)).validUntil).toBe('2026-11-16');
});

test('«Válida hasta» is required and never before the creation day, on create and on edit', async () => {
	const missing = { ...quote1043 } as Partial<typeof quote1043>;
	delete missing.valid_until;
	expect(Object.keys(errorsOf(await createQuote(db, missing, SALES)))).toEqual(['valid_until']);
	const tooSoon = await createQuote(db, { ...quote1043, valid_until: '2026-10-31' }, SALES);
	const message = 'No puede ser antes del día en que se hizo la cotización';
	expect(errorsOf(tooSoon)).toEqual({ valid_until: message });
	const id = await fixture.quote({ ...quote1043, valid_until: '2026-11-01' });
	vi.setSystemTime(new Date('2026-11-11T15:00:00Z'));
	expect((await read(id)).state).toBe('EXPIRED');
	const edit = { ...quote1043, id, valid_until: '2026-10-31' };
	expect(errorsOf(await updateQuote(db, edit, SALES))).toEqual({ valid_until: message });
	expect(
		await updateQuote(db, { ...edit, valid_until: '2026-11-01', rental_days: 1 }, SALES)
	).toEqual({ ok: true, id });
});

test('an expired quote is renewed by editing it: a new «Válida hasta»', async () => {
	const id = await fixture.quote(quote1043);
	vi.setSystemTime(new Date('2026-12-02T15:00:00Z'));
	expect((await read(id)).state).toBe('EXPIRED');
	await updateQuote(db, { ...quote1043, id, valid_until: '2027-01-01' }, SALES);
	expect((await read(id)).state).toBe('VALID');
});

test('«Cliente nuevo» creates its contact, automatic document, in the same batch, linked', async () => {
	const input = {
		...quote1043,
		client_id: null,
		client_name: 'Colegio San José',
		client_phone: '604 444 1500'
	};
	const id = await fixture.quote(input);
	const contact = database
		.prepare("select id, phone, document_id from contacts where full_name = 'Colegio San José'")
		.get();
	expect(contact).toMatchObject({
		phone: '576044441500',
		document_id: expect.stringMatching(/^@/)
	});
	expect((await read(id)).clientId).toBe(contact?.id);
	const created = database
		.prepare("select entity_type, action from events where action = 'CREATED' order by id")
		.all();
	expect(created.slice(-2)).toEqual([
		{ entity_type: 'CONTACT', action: 'CREATED' },
		{ entity_type: 'QUOTE', action: 'CREATED' }
	]);
	const refused = await createQuote(db, { ...input, client_phone: '123' }, SALES);
	expect(Object.keys(errorsOf(refused))).toEqual(['client_phone']);
});

test('«Cliente nuevo» on an edit makes one contact, the quote moves to it, and the edit logs its snapshot', async () => {
	const id = await fixture.quote(quote1043);
	const fresh = { ...quote1043, id, client_id: null, client_name: 'Colegio San José' };
	expect(await updateQuote(db, fresh, SALES)).toEqual({ ok: true, id });
	const contacts = database
		.prepare("select id from contacts where full_name = 'Colegio San José'")
		.all();
	expect(contacts).toHaveLength(1);
	expect((await read(id)).clientId).toBe(contacts[0].id);
	expect(quoteEvents()[1]).toMatchObject({
		action: 'EDITED',
		before: { client_attributes: expect.stringContaining('Luz Marina Restrepo') },
		after: { client_attributes: expect.stringContaining('Colegio San José') }
	});
});

test('«Cliente nuevo» capitalizes the name, and the quote freezes the capitalized one', async () => {
	const fresh = { ...quote1043, client_id: null, client_name: 'luz marina restrepo' };
	const id = await fixture.quote({ ...fresh, client_phone: '315 220 7781' });
	const contact = database.prepare("select full_name from contacts where phone = '573152207781'");
	expect(contact.get()?.full_name).toBe('Luz Marina Restrepo');
	expect((await read(id)).client.name).toBe('Luz Marina Restrepo');
});

test("a quote freezes the picked contact's username, not the typed one; «Cliente nuevo» saves the typed one", async () => {
	await fixture.editContact(LUZ_MARINA, { whatsapp: 'LuzMarinaR' });
	const picked = await fixture.quote({ ...quote1043, client_whatsapp: '@otro_usuario' });
	expect((await read(picked)).client).toMatchObject({
		phone: '573104428890',
		whatsapp: 'LuzMarinaR'
	});
	const fresh = await fixture.quote({
		...quote1043,
		client_id: null,
		client_name: 'Colegio San José',
		client_phone: '',
		client_whatsapp: '@ColegioSJ'
	});
	expect((await read(fresh)).client).toEqual({
		name: 'Colegio San José',
		phone: null,
		whatsapp: 'ColegioSJ'
	});
	const contact = database
		.prepare("select phone, whatsapp from contacts where full_name = 'Colegio San José'")
		.get();
	expect(contact).toEqual({ phone: null, whatsapp: 'ColegioSJ' });
});

test("the client's name and phone are the quote's snapshot: renaming the contact changes nothing", async () => {
	const id = await fixture.quote({
		...quote1043,
		client_name: 'Luz Marina Restrepo (mamá de la novia)'
	});
	await fixture.editContact(LUZ_MARINA, { full_name: 'Luz M. Restrepo', phone: '573000000000' });
	expect((await read(id)).client).toEqual({
		name: 'Luz Marina Restrepo (mamá de la novia)',
		phone: '573104428890',
		whatsapp: null
	});
	const contact = database.prepare(`select full_name from contacts where id = ${LUZ_MARINA}`).get();
	expect(contact).toEqual({ full_name: 'Luz M. Restrepo' });
});

test('creating logs a QUOTE CREATED event; created_by and updated_by are the actor', async () => {
	const created = await createQuote(db, quote1043, SALES);
	expect(created).toEqual({ ok: true, id: expect.any(Number) });
	expect(quoteEvents()).toEqual([expect.objectContaining({ action: 'CREATED', before: null })]);
	const select = 'select created_by, updated_by from quotes where id = ?';
	const row = database.prepare(select).get(created.ok ? created.id : null);
	expect(row).toEqual({ created_by: 'sales', updated_by: 'sales' });
});

test('an edit logs only the changed fields; a save with no change logs nothing', async () => {
	const id = await fixture.quote(quote1043);
	expect(await updateQuote(db, { ...quote1043, id }, SALES)).toEqual({ ok: true, id });
	expect(quoteEvents()).toHaveLength(1);
	await updateQuote(db, { ...quote1043, id, discount_percent: 0, transport_cost: null }, SALES);
	const { action, before, after } = quoteEvents()[1];
	expect(action).toBe('EDITED');
	expect(before).toMatchObject({ transport_cost: 180000, quote_total: 1173600 });
	expect(after).toMatchObject({ transport_cost: null, quote_total: 1104000 });
	expect(Object.keys(after).sort()).toEqual(['attributes', 'quote_total', 'transport_cost']);
	expect(JSON.parse(before.attributes)).toMatchObject({ discount_percent: 10, discount: 110400 });
	expect(JSON.parse(after.attributes)).not.toHaveProperty('discount');
});

test('lines already on the quote keep their frozen name and price; an added line takes today’s', async () => {
	const id = await fixture.quote(quote1043);
	await fixture.editProduct(TIFFANY, { name: 'Silla Tiffany', rental_price: '2800' });
	await fixture.editProduct(WINE_GLASS, { rental_price: '1000' });
	const items = [quote1043.quote_items[0], { product_id: WINE_GLASS, qty: 50, unit_price: 1000 }];
	await updateQuote(db, { ...quote1043, id, quote_items: items }, SALES);
	const lines = (await read(id)).items;
	expect(lines.map((line) => [line.name, line.list_price, line.unit_price])).toEqual([
		['Silla Tiffany dorada', 2500, 2500],
		['Copa para vino tinto', 900, 1000]
	]);
});

test('changing the client changes client_id and its snapshot together', async () => {
	const id = await fixture.quote(quote1043);
	await updateQuote(
		db,
		{ ...quote1043, id, client_id: POSTOBON, client_name: 'Postobón S.A.' },
		SALES
	);
	expect(await read(id)).toMatchObject({
		clientId: POSTOBON,
		client: { name: 'Postobón S.A.', phone: '576045765100' }
	});
	expect(Object.keys(quoteEvents()[1].after).sort()).toEqual(['client_attributes', 'client_id']);
});

test("a converted quote can't be edited, and a quote that doesn't exist neither", async () => {
	const id = await fixture.quote(quote1043);
	await convert(id);
	expect((await read(id)).state).toBe('CONVERTED');
	const result = await updateQuote(db, { ...quote1043, id, discount_percent: 0 }, SALES);
	expect(result).toMatchObject({ ok: false, message: expect.stringContaining('ya se convirtió') });
	expect((await read(id)).discount).toBe(110400);
	expect(await updateQuote(db, { ...quote1043, id: 99 }, SALES)).toMatchObject({ ok: false });
	expect(await getQuote(db, 99, SALES)).toBeNull();
});

test('WAREHOUSE and DRIVER get a 403 creating, editing or reading a quote', async () => {
	const id = await fixture.quote(quote1043);
	const attempts = [WAREHOUSE, DRIVER].flatMap((actor) => [
		createQuote(db, quote1043, actor),
		updateQuote(db, { ...quote1043, id }, actor),
		getQuote(db, id, actor),
		getQuoteFormOptions(db, actor)
	]);
	for (const attempt of attempts) {
		expect(isHttpError(await attempt.catch((caught) => caught), 403)).toBe(true);
	}
	expect(database.prepare('select count(*) as count from quotes').get()).toEqual({ count: 1 });
});

async function createThreeStates(jorgeFields: Record<string, string> = {}) {
	vi.setSystemTime(new Date('2026-10-31T15:00:00Z'));
	const jorgeName = 'Jorge Iván Betancur';
	const jorge = await fixture.contact({
		full_name: jorgeName,
		phone: '573007712043',
		...jorgeFields
	});
	const line = { product_id: TIFFANY, qty: 10, unit_price: 2500 };
	const listed = { rental_days: 1, quote_items: [line], discount_percent: 0 };
	const postobon = { client_id: POSTOBON, client_name: 'Postobón S.A.' };
	const valid = await fixture.quote({ ...listed, ...postobon, valid_until: '2026-11-01' });
	const expired = await fixture.quote({
		...listed,
		client_id: LUZ_MARINA,
		valid_until: '2026-10-31'
	});
	const client = { client_id: jorge, client_name: jorgeName };
	const converted = await fixture.quote({ ...listed, ...client, valid_until: '2026-10-31' });
	await convert(converted, { ...client, ...listed, order_items: [line] });
	vi.setSystemTime(NOVEMBER_1);
	return { valid, expired, converted };
}

const ANY_EVENT = { from: '', to: '' };

async function listIds(input: object = {}) {
	return (await listQuotes(db, { ...ANY_EVENT, ...input }, SALES)).quotes.map((quote) => quote.id);
}

test("Desde and Hasta are the event date, this week's in Bogotá when absent, no bound when empty", async () => {
	vi.setSystemTime(new Date('2026-08-13T01:00:00Z'));
	const onEvent = (eventDate: string) => fixture.quote({ ...quote1043, event_date: eventDate });
	const monday = await onEvent('2026-08-10');
	const sunday = await onEvent('2026-08-16');
	const nextMonday = await onEvent('2026-08-17');
	const lastSunday = await onEvent('2026-08-09');
	const defaulted = await listQuotes(db, {}, SALES);
	expect(defaulted.quotes.map(({ id }) => id)).toEqual([sunday, monday]);
	expect(defaulted.filters).toMatchObject({ from: '2026-08-10', to: '2026-08-16' });
	expect(await listIds({ from: '2026-08-17', to: '2026-08-17' })).toEqual([nextMonday]);
	expect(await listIds({ from: '', to: '2026-08-09' })).toEqual([lastSunday]);
	expect(await listIds({ from: '2026-08-16', to: '' })).toEqual([nextMonday, sunday]);
	expect(await listIds()).toEqual([lastSunday, nextMonday, sunday, monday]);
});

test('rows keep their state with no state filter; an old link or cookie with estado is ignored', async () => {
	const { valid, expired, converted } = await createThreeStates();
	const listed = await listQuotes(db, { ...ANY_EVENT, estado: 'EXPIRED', state: 'EXPIRED' }, SALES);
	expect(listed.quotes.map(({ id, state }) => [id, state])).toEqual([
		[converted, 'CONVERTED'],
		[expired, 'EXPIRED'],
		[valid, 'VALID']
	]);
	expect(listed.filters).not.toHaveProperty('state');
});

test('Cliente, Válida hasta and Total sort too', async () => {
	await createThreeStates();
	for (const sort of ['client', 'validUntil', 'total']) {
		expect(await listIds({ sort, direction: 'asc' })).toHaveLength(3);
		expect(await listIds({ sort, direction: 'desc' })).toHaveLength(3);
	}
});

test('?orden sorts by number, event date or lifecycle state, ties by number; none keeps number descending', async () => {
	const { valid, expired, converted } = await createThreeStates();
	expect(await listIds({ sort: 'id', direction: 'asc' })).toEqual([valid, expired, converted]);
	expect(await listIds({ sort: 'id', direction: 'desc' })).toEqual([converted, expired, valid]);
	expect(await listIds({ sort: 'status', direction: 'asc' })).toEqual([valid, expired, converted]);
	expect(await listIds({ sort: 'status', direction: 'desc' })).toEqual([converted, expired, valid]);
	expect(await listIds({})).toEqual([converted, expired, valid]);
	const page = await listQuotes(db, { ...ANY_EVENT, sort: 'id', direction: 'asc' }, SALES);
	expect(page.filters).toMatchObject({ sort: 'id', direction: 'asc' });
});

test("the text filter is the order list's: a name in another word order, or three digits of the phone", async () => {
	const { valid, expired, converted } = await createThreeStates();
	expect(await listIds({ text: 'restrepo  LUZ' })).toEqual([expired]);
	expect(await listIds({ text: '576 5' })).toEqual([valid]);
	expect(await listIds({ text: 'betancur', page: '1' })).toEqual([converted]);
});

async function createQuotesThrough(lastId: number): Promise<void> {
	for (let id = 0; id < lastId;) {
		id = await fixture.quote(quote1043);
	}
}

test('a typed number finds its quote, OR-ed with the phones holding it, whatever the dates', async () => {
	await createQuotesThrough(99);
	const atNumber = await fixture.quote(quote1043);
	expect(atNumber).toBe(100);
	const postobon = await fixture.quote({
		...quote1043,
		client_id: POSTOBON,
		client_name: 'Postobón S.A.'
	});
	expect(await listIds({ text: '100' })).toEqual([postobon, atNumber]);
	expect(await listIds({ text: '#100' })).toEqual([atNumber]);
	expect(await listIds({ text: '#100', from: '2027-01-01' })).toEqual([atNumber]);
	expect(await listIds({ text: '101', from: '2027-01-01' })).toEqual([postobon]);
	expect(await listIds({ text: '100', from: '2027-01-01' })).toEqual([atNumber]);
});

test("letters also find the snapshot's username, without the @ and ignoring case", async () => {
	const { converted } = await createThreeStates({ whatsapp: 'LuzMarinaR' });
	expect(await listIds({ text: 'luzma' })).toEqual([converted]);
	expect(await listIds({ text: '@LUZMA' })).toEqual([converted]);
});

test('a quote is not saved without an event date, new or edited', async () => {
	for (const eventDate of ['', null, undefined]) {
		const created = await createQuote(db, { ...quote1043, event_date: eventDate }, SALES);
		expect(errorsOf(created)).toEqual({ event_date: 'Escoge la fecha del evento' });
	}
	const id = await fixture.quote(quote1043);
	const edited = await updateQuote(db, { ...quote1043, id, event_date: '' }, SALES);
	expect(errorsOf(edited)).toEqual({ event_date: 'Escoge la fecha del evento' });
	expect((await read(id)).eventDate).toBe('2026-12-12');
});

test('each row carries what the list shows: the state, the event date and a pending transport', async () => {
	const id = await fixture.quote({ ...quote1043, transport_cost: null });
	const [quote] = (await listQuotes(db, ANY_EVENT, SALES)).quotes;
	expect(quote).toEqual({
		id,
		clientName: 'Luz Marina Restrepo',
		eventDate: '2026-12-12',
		validUntil: '2026-12-01',
		state: 'VALID',
		quoteTotal: 993600,
		isTransportPending: true,
		hasNotes: false
	});
});

test('newest first, a page at a time; a page past the last shows the last; no quote at all is told apart', async () => {
	const empty = await listQuotes(db, ANY_EVENT, SALES);
	expect([empty.hasRecords, empty.total, empty.pageCount]).toEqual([false, 0, 1]);
	const line = { product_id: TIFFANY, qty: 10, unit_price: 2500 };
	const ids: number[] = [];
	for (let i = 0; i < PAGE_SIZE + 3; i += 1) {
		const quote = { client_id: POSTOBON, valid_until: '2026-12-01', quote_items: [line] };
		ids.push(await fixture.quote(quote));
	}
	const first = await listQuotes(db, ANY_EVENT, SALES);
	expect(first.quotes).toHaveLength(PAGE_SIZE);
	expect([first.quotes[0].id, first.total, first.pageCount, first.hasRecords]).toEqual([
		ids[PAGE_SIZE + 2],
		PAGE_SIZE + 3,
		2,
		true
	]);
	const last = await listQuotes(db, { ...ANY_EVENT, page: '9' }, SALES);
	const oldestThree = ids.slice(0, 3).reverse();
	expect([last.filters.page, last.quotes.map((quote) => quote.id)]).toEqual([2, oldestThree]);
	const none = await listQuotes(db, { from: '2031-01-01', to: '' }, SALES);
	expect([none.total, none.hasRecords]).toEqual([0, true]);
});

test('WAREHOUSE and DRIVER get a 403 on the list', async () => {
	for (const actor of [WAREHOUSE, DRIVER]) {
		const refusal = await listQuotes(db, {}, actor).catch((caught) => caught);
		expect(isHttpError(refusal, 403)).toBe(true);
	}
});

test('the detail names the lines whose product was deactivated since: they stay on the quote', async () => {
	const id = await fixture.quote(quote1043);
	expect((await getQuoteDetail(db, id, SALES))?.inactiveProductIds).toEqual([]);
	await fixture.editProduct(ROUND_TABLE, { active: 'off' });
	const quote = await getQuoteDetail(db, id, SALES);
	expect([quote?.inactiveProductIds, quote?.items.length]).toEqual([[ROUND_TABLE], 3]);
	expect(await getQuoteDetail(db, 99, SALES)).toBeNull();
});

test('the detail returns «Notas internas», newest first, signed by their author', async () => {
	const id = await fixture.quote(quote1043);
	expect((await getQuoteDetail(db, id, SALES))?.notes).toEqual([]);
	await addNote(db, { subject: 'QUOTE', id, text: 'Pidió precio especial' }, SALES);
	await addNote(db, { subject: 'QUOTE', id, text: 'Llamar el lunes' }, MANAGER);
	expect((await getQuoteDetail(db, id, SALES))?.notes).toMatchObject([
		{ text: 'Llamar el lunes', author: 'manager', canChange: false },
		{ text: 'Pidió precio especial', author: 'sales', canChange: true }
	]);
});

test("a new quote's «Nota» is its first nota, in the same batch; a blank one adds none", async () => {
	const noted = await createQuote(
		db,
		{ ...quote1043, note: '  Cliente de la boda de 2025 ' },
		SALES
	);
	const blank = await createQuote(db, { ...quote1043, note: '  ' }, SALES);
	const thread = async (id: number) => (await getQuoteDetail(db, id, SALES))?.notes;
	expect(await thread(noted.ok ? noted.id : 0)).toMatchObject([
		{ text: 'Cliente de la boda de 2025', author: 'sales' }
	]);
	expect(await thread(blank.ok ? blank.id : 0)).toEqual([]);
	expect(database.prepare('select attributes from quotes where id = 1').get()).toEqual({
		attributes: expect.not.stringContaining('boda')
	});
});

test('the timeline lists created, edited and converted, newest first, without before or after', async () => {
	const created = await createQuote(db, quote1043, SALES);
	const id = created.ok ? created.id : 0;
	await updateQuote(db, { ...quote1043, id, discount_percent: 0 }, SALES);
	const converted = await convertQuote(db, { quote: id, order: orderInput() }, MANAGER);
	const orderId = converted.ok ? converted.id : 0;
	const entries = await getQuoteTimeline(db, id, SALES);
	expect(
		entries?.map(({ action, orderId, actorUsername }) => [action, orderId, actorUsername])
	).toEqual([
		['CONVERTED', orderId, 'manager'],
		['EDITED', null, 'sales'],
		['CREATED', null, 'sales']
	]);
	expect(Object.keys(entries?.[0] ?? {}).sort()).toEqual([
		'action',
		'actorUsername',
		'createdAt',
		'id',
		'orderId'
	]);
	expect(await getQuoteTimeline(db, 99, SALES)).toBeNull();
});

test('an edit opens into its changes: Spanish labels, «Por acordar», lines per product', async () => {
	const id = await fixture.quote(quote1043);
	const items = [quote1043.quote_items[0], { ...quote1043.quote_items[1], qty: 15 }];
	const edit = {
		...quote1043,
		id,
		event_date: '2026-12-13',
		transport_cost: null,
		quote_items: items
	};
	await updateQuote(db, { ...edit, observations: 'Llamar antes' }, SALES);
	const [edited] = database.prepare("select id from events where action = 'EDITED'").all();
	const changes = await getQuoteChange(db, { quote: id, event: edited.id }, SALES);
	expect(changes).toEqual([
		{ label: 'Fecha del evento', change: '12 dic 2026 → 13 dic 2026' },
		{ label: 'Mesa redonda 10 puestos', change: 'Cantidad 12 → 15' },
		{ label: 'Copa para vino tinto', change: 'Quitada: 120 × $900' },
		{ label: 'Transporte', change: '$180.000 → Por acordar' },
		{
			label: 'Observaciones para el cliente',
			change: 'Precios incluyen montaje y desmontaje → Llamar antes'
		}
	]);
	const [created] = database.prepare("select id from events where action = 'CREATED'").all();
	expect(await getQuoteChange(db, { quote: id, event: created.id }, SALES)).toBeNull();
	expect(await getQuoteChange(db, { quote: 99, event: edited.id }, SALES)).toBeNull();
});

test('an edit of «Quién transporta» opens into its change, after the place', async () => {
	const id = await fixture.quote(quote1043);
	const edit = { ...quote1043, id, address_2: null, transported_by: 'CLIENT' };
	await updateQuote(db, edit, SALES);
	const [edited] = database.prepare("select id from events where action = 'EDITED'").all();
	expect(await getQuoteChange(db, { quote: id, event: edited.id }, SALES)).toEqual([
		{
			label: 'Lugar del evento, segunda línea',
			change: 'Salón Social Torre Verde, piso 2 → —'
		},
		{ label: 'Quién transporta', change: 'La empresa → El cliente' }
	]);
});

test('WAREHOUSE and DRIVER get a 403 on the detail, the timeline and an edit’s changes', async () => {
	const id = await fixture.quote(quote1043);
	for (const actor of [WAREHOUSE, DRIVER]) {
		const attempts = [
			getQuoteDetail(db, id, actor),
			getQuoteTimeline(db, id, actor),
			getQuoteChange(db, { quote: id, event: 1 }, actor)
		];
		for (const attempt of attempts) {
			expect(isHttpError(await attempt.catch((caught) => caught), 403)).toBe(true);
		}
	}
});

test('the form adds lines from the active catalog only: «Silla Rimax» is out', async () => {
	const { products } = await getQuoteFormOptions(db, SALES);
	expect(products.map((product) => product.name)).toEqual([
		'Copa para vino tinto',
		'Mesa redonda 10 puestos',
		'Silla Tiffany dorada'
	]);
});

function readQuoteRow(id: number) {
	return database.prepare('select * from quotes where id = ?').get(id);
}

function countRows() {
	return database
		.prepare(
			'select (select count(*) from quotes) as quotes, (select count(*) from events) as events'
		)
		.get();
}

test('«Duplicar» reprices every line from today’s catalog: name, list price and price to charge', async () => {
	const lines = [{ product_id: TIFFANY, qty: 120, unit_price: 2200 }];
	const id = await fixture.quote({ ...quote1043, quote_items: lines, discount_percent: 0 });
	await fixture.editProduct(TIFFANY, { name: 'Silla Tiffany oro', rental_price: '2800' });
	const copy = await getQuoteDuplicate(db, id, SALES);
	expect(copy?.draft.items).toEqual([
		{
			product_id: TIFFANY,
			name: 'Silla Tiffany oro',
			qty: 120,
			list_price: 2800,
			unit_price: 2800,
			line_total: 120 * 2800 * 2
		}
	]);
	expect(copy).toMatchObject({
		source: { kind: 'QUOTE', id },
		removed: [],
		draft: {
			clientId: LUZ_MARINA,
			address1: quote1043.address_1,
			rentalDays: 2,
			discount: 0,
			transportCost: 180000,
			observations: quote1043.observations
		}
	});
});

test('«Duplicar» keeps «por acordar», and leaves inactive products out, naming them', async () => {
	const items = [...quote1043.quote_items, { product_id: RIMAX, qty: 10, unit_price: 1500 }];
	await fixture.editProduct(RIMAX, { active: 'on' });
	const id = await fixture.quote({ ...quote1043, quote_items: items, transport_cost: null });
	await fixture.editProduct(ROUND_TABLE, { active: 'off' });
	await fixture.editProduct(RIMAX, { active: 'off' });
	const copy = await getQuoteDuplicate(db, id, SALES);
	expect(copy?.draft.transportCost).toBeNull();
	expect(copy?.draft.items.map((item) => item.product_id)).toEqual([TIFFANY, WINE_GLASS]);
	expect(copy?.removed).toEqual(['Mesa redonda 10 puestos', 'Silla Rimax']);
});

test('«Duplicar» keeps an other-product line as it was typed, charged once', async () => {
	const aguardiente = { product_id: -1, name: 'Aguardiente', qty: 10, unit_price: 50000 };
	const items = [quote1043.quote_items[0], aguardiente];
	const id = await fixture.quote({ ...quote1043, quote_items: items });
	const copy = await getQuoteDuplicate(db, id, SALES);
	expect(copy?.draft.items[1]).toEqual({ ...aguardiente, list_price: 50000, line_total: 500000 });
	expect(copy?.removed).toEqual([]);
});

test("«Duplicar» carries the discount's percentage", async () => {
	const id = await fixture.quote(quote1043);
	await fixture.editProduct(TIFFANY, { active: 'off' });
	await fixture.editProduct(WINE_GLASS, { active: 'off' });
	const copy = await getQuoteDuplicate(db, id, SALES);
	expect(copy?.draft.items.map((item) => item.line_total)).toEqual([288000]);
	expect([copy?.draft.discountPercent, copy?.draft.discount]).toEqual([10, 28800]);
});

test('the discount reads as its percentage, only when it changes', async () => {
	const id = await fixture.quote(quote1043);
	await updateQuote(db, { ...quote1043, id, discount_percent: 15 }, SALES);
	const items = [{ ...quote1043.quote_items[0], qty: 100 }, ...quote1043.quote_items.slice(1)];
	await updateQuote(db, { ...quote1043, id, discount_percent: 15, quote_items: items }, SALES);
	const edits = database
		.prepare("select id from events where action = 'EDITED' order by id")
		.all()
		.map((edit) => getQuoteChange(db, { quote: id, event: edit.id }, SALES));
	expect(await Promise.all(edits)).toEqual([
		[{ label: 'Descuento', change: '10 % → 15 %' }],
		[{ label: 'Silla Tiffany dorada', change: 'Cantidad 120 → 100' }]
	]);
});

test('a quote whose every product is inactive opens empty, and saving it needs a line', async () => {
	const id = await fixture.quote(quote1043);
	for (const productId of [TIFFANY, ROUND_TABLE, WINE_GLASS]) {
		await fixture.editProduct(productId, { active: 'off' });
	}
	const copy = await getQuoteDuplicate(db, id, SALES);
	expect([copy?.draft.items, copy?.removed.length]).toEqual([[], 3]);
	const result = await createQuote(db, { ...quote1043, quote_items: [] }, SALES);
	expect(errorsOf(result)).toMatchObject({ quote_items: 'Agrega al menos un producto' });
});

function draftInput(draft: QuoteDraft) {
	return {
		client_id: draft.clientId,
		client_name: draft.client.name,
		event_date: '2026-12-12',
		valid_until: '2026-12-01',
		rental_days: draft.rentalDays,
		quote_items: draft.items.map((item) => ({
			product_id: item.product_id,
			qty: item.qty,
			unit_price: item.unit_price
		})),
		discount_percent: draft.discountPercent ?? 0,
		transport_cost: draft.transportCost,
		transported_by: draft.transportedBy,
		address_1: draft.address1,
		address_2: draft.address2,
		observations: draft.observations
	};
}

test('nothing is written until saved; the copy takes the next number and leaves the original as it was', async () => {
	const id = await fixture.quote(quote1043);
	const original = readQuoteRow(id);
	const before = countRows();
	const copy = await getQuoteDuplicate(db, id, SALES);
	expect(countRows()).toEqual(before);
	expect(await getQuoteDuplicate(db, 99, SALES)).toBeNull();
	if (null === copy) {
		throw new Error('No copy');
	}
	expect(await fixture.quote(draftInput(copy.draft))).toBe(id + 1);
	expect(readQuoteRow(id)).toEqual(original);
	const events = database
		.prepare("select entity_id, action from events where entity_type = 'QUOTE' order by id")
		.all();
	expect(events).toEqual([
		{ entity_id: id, action: 'CREATED' },
		{ entity_id: id + 1, action: 'CREATED' }
	]);
});

test('the client link token is set once: editing keeps it, a duplicate gets its own', async () => {
	const id = await fixture.quote(quote1043);
	const token = await getQuotePublicToken(db, id, SALES);
	expect(String(token)).toMatch(/^[0-9a-z]{13}$/);
	expect(await updateQuote(db, { ...quote1043, id, discount_percent: 0 }, SALES)).toMatchObject({
		ok: true
	});
	expect(await getQuotePublicToken(db, id, SALES)).toBe(token);
	const copy = await getQuoteDuplicate(db, id, SALES);
	const duplicate = await fixture.quote(draftInput(copy?.draft as QuoteDraft));
	expect(await getQuotePublicToken(db, duplicate, SALES)).not.toBe(token);
	const events = database.prepare('select after from events').all();
	expect(JSON.stringify(events)).not.toContain(String(token));
	for (const actor of [WAREHOUSE, DRIVER]) {
		const refusal = await getQuotePublicToken(db, id, actor).catch((caught) => caught);
		expect(isHttpError(refusal, 403)).toBe(true);
	}
});

test('WAREHOUSE and DRIVER get a 403 duplicating', async () => {
	const id = await fixture.quote(quote1043);
	for (const actor of [WAREHOUSE, DRIVER]) {
		const refusal = await getQuoteDuplicate(db, id, actor).catch((caught) => caught);
		expect(isHttpError(refusal, 403)).toBe(true);
	}
});

function orderInput(overrides: object = {}) {
	const trip = { time: '08:00', address_1: quote1043.address_1, address_2: quote1043.address_2 };
	return {
		client_id: LUZ_MARINA,
		client_name: 'Luz Marina Restrepo',
		event_date: '2026-12-12',
		delivery_date: '2026-12-11',
		pickup_date: '2026-12-13',
		rental_days: 2,
		delivery_attributes: { ...trip, method: 'COMPANY_DELIVERY' },
		pickup_attributes: { ...trip, method: 'COMPANY_PICKUP' },
		order_items: quote1043.quote_items,
		discount_percent: 10,
		transport_cost: 180000,
		deposit_amount: 0,
		observations: quote1043.observations,
		...overrides
	};
}

async function convert(quote: number, overrides: object = {}): Promise<number> {
	const result = await convertQuote(db, { quote, order: orderInput(overrides) }, SALES);
	if (!result.ok) {
		throw new Error(JSON.stringify(result));
	}
	return result.id;
}

function countOrders() {
	return database.prepare('select count(*) as orders from orders').get();
}

test('the form opens filled from the quote, with its client as the contact is today, and writes nothing', async () => {
	const id = await fixture.quote(quote1043);
	await fixture.editContact(LUZ_MARINA, { full_name: 'Luz Marina Restrepo Gil' });
	const before = { ...countRows(), ...countOrders() };
	const conversion = await getQuoteConversion(db, id, SALES);
	expect(conversion).toMatchObject({
		quote: { id, state: 'VALID', rentalDays: 2, discount: 110400, transportCost: 180000 },
		client: { id: LUZ_MARINA, fullName: 'Luz Marina Restrepo Gil', phone: '573104428890' }
	});
	expect(conversion?.holidayDates).toContain('2026-12-08');
	expect({ ...countRows(), ...countOrders() }).toEqual(before);
	expect((await read(id)).state).toBe('VALID');
	expect(await getQuoteConversion(db, 99, SALES)).toBeNull();
});

test('the conversion marks a client carrying Vetado, for the warning under «Cliente»', async () => {
	const id = await fixture.quote(quote1043);
	expect((await getQuoteConversion(db, id, SALES))?.client.isBanned).toBe(false);
	await fixture.editContact(LUZ_MARINA, { labels: ['BANNED'] });
	expect((await getQuoteConversion(db, id, SALES))?.client.isBanned).toBe(true);
});

test('getQuoteDetail and the duplicate say whether the client carries Vetado', async () => {
	const id = await fixture.quote(quote1043);
	expect((await getQuoteDetail(db, id, SALES))?.isClientBanned).toBe(false);
	expect((await getQuoteDuplicate(db, id, SALES))?.isClientBanned).toBe(false);
	await fixture.editContact(LUZ_MARINA, { labels: ['BANNED'] });
	expect((await getQuoteDetail(db, id, SALES))?.isClientBanned).toBe(true);
	expect((await getQuoteDuplicate(db, id, SALES))?.isClientBanned).toBe(true);
});

test('a client carrying Vetado saves a quote like any other, with no extra step', async () => {
	await fixture.editContact(LUZ_MARINA, { labels: ['BANNED'] });
	expect((await read(await fixture.quote(quote1043))).clientId).toBe(LUZ_MARINA);
});

test('cancelling the order leaves the quote converted', async () => {
	const id = await fixture.quote(quote1043);
	const orderId = await convert(id);
	const reason = 'El cliente aplazó el evento';
	expect(await cancelOrder(db, { id: orderId, reason }, SALES)).toMatchObject({ ok: true });
	expect(await read(id)).toMatchObject({ orderId, state: 'CONVERTED' });
});

test('an order that came from no quote has no source quote', async () => {
	const id = await fixture.quote(quote1043);
	await convert(id);
	expect(await getSourceQuoteId(db, 99, SALES)).toBeNull();
});

test('a new quote is valid through Bogotá’s today plus QUOTES_VALIDITY_DAYS, at 11:30 p.m. too', async () => {
	vi.setSystemTime(new Date('2026-11-01T04:30:00Z'));
	const setting = database
		.prepare("select value from settings where key = 'QUOTES_VALIDITY_DAYS'")
		.get();
	expect((await getQuoteFormOptions(db, SALES)).validUntil).toBe(
		addDays('2026-10-31', Number(setting?.value))
	);
});

test("the printout carries the contact's document as it is when printed, and none for an automatic one", async () => {
	const fresh = { client_id: null, client_name: 'Colegio San José', client_phone: '604 444 1500' };
	const id = await fixture.quote({ ...quote1043, ...fresh });
	expect(await getQuotePrintout(db, id, SALES)).toMatchObject({
		quote: { id },
		document: null,
		company: { COMPANY_NAME: expect.any(String) }
	});
	const { clientId } = await read(id);
	await fixture.editContact(Number(clientId), { document_id: '43521789' }, SALES);
	expect((await getQuotePrintout(db, id, SALES))?.document).toBe('43521789');
	expect(await getQuotePrintout(db, 99, SALES)).toBeNull();
});

test('WAREHOUSE and DRIVER get a 403 on the printout', async () => {
	const id = await fixture.quote(quote1043);
	for (const actor of [WAREHOUSE, DRIVER]) {
		const refusal = await getQuotePrintout(db, id, actor).catch((caught) => caught);
		expect(isHttpError(refusal, 403)).toBe(true);
	}
});

test('«Quién transporta» is saved and edited; left out, a new quote is the company; it never touches transport', async () => {
	const pending = await fixture.quote({
		...quote1043,
		transport_cost: null,
		transported_by: 'CLIENT'
	});
	expect(await read(pending)).toMatchObject({ transportedBy: 'CLIENT', transportCost: null });
	const edit = { ...quote1043, id: pending, transport_cost: null, transported_by: 'COMPANY' };
	expect(await updateQuote(db, edit, SALES)).toMatchObject({ ok: true });
	expect(await read(pending)).toMatchObject({ transportedBy: 'COMPANY', transportCost: null });
	const free = await fixture.quote({ ...quote1043, transport_cost: 0, transported_by: 'CLIENT' });
	expect(await read(free)).toMatchObject({ transportedBy: 'CLIENT', transportCost: 0 });
	expect((await read(await fixture.quote(quote1043))).transportedBy).toBe('COMPANY');
});

test('«Quién transporta» is required: empty or anything but the company or the client fails on its field', async () => {
	for (const transportedBy of [undefined, null, '', 'EXTERNAL_CARRIER']) {
		const result = await createQuote(db, { ...quote1043, transported_by: transportedBy }, SALES);
		expect(errorsOf(result)).toEqual({ transported_by: 'Escoge quién transporta' });
	}
});

test('«Duplicar» copies who transports', async () => {
	const id = await fixture.quote({ ...quote1043, transported_by: 'CLIENT' });
	expect((await getQuoteDuplicate(db, id, SALES))?.draft.transportedBy).toBe('CLIENT');
});

test('«Convertir en pedido» fills both methods from who transports; the order keeps no copy of it', async () => {
	const byClient = await fixture.quote({ ...quote1043, transported_by: 'CLIENT' });
	expect((await getQuoteConversion(db, byClient, SALES))?.methods).toEqual({
		deliveryMethod: 'CLIENT_PICKUP',
		returnMethod: 'CLIENT_RETURN'
	});
	const byCompany = await fixture.quote(quote1043);
	expect((await getQuoteConversion(db, byCompany, SALES))?.methods).toEqual({
		deliveryMethod: 'COMPANY_DELIVERY',
		returnMethod: 'COMPANY_PICKUP'
	});
	const orderId = await convert(byClient);
	expect(JSON.stringify(await getOrder(db, orderId, SALES))).not.toContain('transported');
});

test("the form's availability counts from the day before the event to the day after", async () => {
	await convert(await fixture.quote(quote1043));
	const chairsFor = async (eventDate: string) => {
		const availability = await getQuoteAvailability(db, { event_date: eventDate }, SALES);
		return availability?.find(({ productId }) => TIFFANY === productId)?.available;
	};
	expect(await chairsFor('2026-12-09')).toBe(500);
	expect(await chairsFor('2026-12-10')).toBe(380);
	expect(await chairsFor('2026-12-14')).toBe(380);
	expect(await chairsFor('2026-12-15')).toBe(500);
});

test('without an event date the form gets no availability, and a saved quote reserves nothing', async () => {
	await fixture.quote(quote1043);
	expect(await getQuoteAvailability(db, { event_date: '' }, SALES)).toBeNull();
	expect(await getQuoteAvailability(db, { event_date: null }, SALES)).toBeNull();
	const availability = await getQuoteAvailability(db, { event_date: '2026-12-12' }, SALES);
	expect(availability?.find(({ productId }) => TIFFANY === productId)?.available).toBe(500);
});

test("WAREHOUSE and DRIVER get a 403 asking for the quote form's availability", async () => {
	for (const actor of [WAREHOUSE, DRIVER]) {
		const refusal = await getQuoteAvailability(db, { event_date: '2026-12-12' }, actor).catch(
			(caught: unknown) => caught
		);
		expect(isHttpError(refusal, 403)).toBe(true);
	}
});

const NOT_EDITABLE = 'Esta cotización ya se convirtió en pedido: no se puede editar.';
const converted = (id: number) => `La cotización #${id} ya se convirtió en pedido.`;
const cancelled = (id: number) =>
	`La cotización #${id} está cancelada: no se puede convertir en pedido.`;
const NOT_EDITABLE_CANCELLED = 'Esta cotización está cancelada: no se puede editar.';
const cannotCancel = (state: StateName, id: number) =>
	({
		VALID: null,
		EXPIRED: `La cotización #${id} está vencida: no se puede cancelar.`,
		CONVERTED: `La cotización #${id} ya se convirtió en pedido: no se puede cancelar.`,
		CANCELLED: `La cotización #${id} ya está cancelada.`
	})[state];
const expired = (id: number) =>
	`La cotización #${id} está vencida: edítala con una nueva fecha de vigencia para convertirla.`;

type StateName = 'VALID' | 'EXPIRED' | 'CONVERTED' | 'CANCELLED';

async function quotesIn(state: StateName, count = 1): Promise<number[]> {
	const ids: number[] = [];
	for (let i = 0; i < count; i++) {
		const id = await fixture.quote(quote1043);
		if ('CONVERTED' === state) {
			await convert(id);
		}
		if ('CANCELLED' === state) {
			await cancelQuote(db, { id }, SALES);
		}
		ids.push(id);
	}
	if ('EXPIRED' === state) {
		vi.setSystemTime(new Date('2026-12-02T15:00:00Z'));
	}
	return ids;
}

test('the convertible read returns the quote, or why it can’t be converted', async () => {
	const [valid] = await quotesIn('VALID');
	expect(await getConvertibleQuote(db, valid, SALES)).toMatchObject({ id: valid, state: 'VALID' });
	expect(await getConvertibleQuote(db, 99, SALES)).toEqual(
		messageRefusal('Esa cotización no existe')
	);
	await convert(valid);
	expect(await getConvertibleQuote(db, valid, SALES)).toEqual(messageRefusal(converted(valid)));
	const old = await fixture.quote(quote1043);
	vi.setSystemTime(new Date('2026-12-02T15:00:00Z'));
	expect(await getConvertibleQuote(db, old, SALES)).toEqual(messageRefusal(expired(old)));
});

const QUOTE_ALLOWS: [StateName, (id: number) => QuoteAllows][] = [
	['VALID', () => ({ edit: null, convert: null, cancel: null, clientLink: null })],
	[
		'EXPIRED',
		(id) => ({
			edit: null,
			convert: expired(id),
			cancel: cannotCancel('EXPIRED', id),
			clientLink: null
		})
	],
	[
		'CONVERTED',
		(id) => ({
			edit: NOT_EDITABLE,
			convert: converted(id),
			cancel: cannotCancel('CONVERTED', id),
			clientLink: null
		})
	],
	[
		'CANCELLED',
		(id) => ({
			edit: NOT_EDITABLE_CANCELLED,
			convert: cancelled(id),
			cancel: cannotCancel('CANCELLED', id),
			clientLink: null
		})
	]
];

test.each(QUOTE_ALLOWS)(
	"a %s quote's detail and conversion allow what its state permits",
	async (state, allows) => {
		const [id] = await quotesIn(state);
		expect((await getQuoteDetail(db, id, SALES))?.allows).toEqual(allows(id));
		expect((await getQuoteConversion(db, id, SALES))?.allows).toEqual({
			convert: allows(id).convert
		});
	}
);

test.each(QUOTE_ALLOWS)(
	'on a %s quote the edit and the conversion agree with its allows',
	async (state) => {
		const [editedId, convertedId, cancelledId] = await quotesIn(state, 3);
		const { edit } = (await getQuoteDetail(db, editedId, SALES))!.allows;
		const { convert } = (await getQuoteDetail(db, convertedId, SALES))!.allows;
		const { cancel } = (await getQuoteDetail(db, cancelledId, SALES))!.allows;
		const cancellation = await cancelQuote(db, { id: cancelledId }, SALES);
		expect(cancellation).toMatchObject(
			null === cancel ? { ok: true } : { ok: false, message: cancel }
		);
		const result = await updateQuote(db, { ...quote1043, id: editedId }, SALES);
		expect(result).toMatchObject(null === edit ? { ok: true } : { ok: false, message: edit });
		const conversion = await convertQuote(db, { quote: convertedId, order: orderInput() }, SALES);
		expect(conversion).toMatchObject(
			null === convert ? { ok: true } : { ok: false, message: convert }
		);
	}
);

test("a role a key doesn't hold reads that action refused", async () => {
	const [id] = await quotesIn('VALID');
	const orders = POLICIES.orders;
	Object.assign(POLICIES, { orders: ['ADMIN', 'MANAGER'] });
	onTestFinished(() => void Object.assign(POLICIES, { orders }));
	expect((await getQuoteDetail(db, id, SALES))?.allows).toEqual({
		edit: null,
		convert: 'Tu rol no permite hacerlo',
		cancel: null,
		clientLink: null
	});
});

test('an empty quote form refuses every required field in Spanish, telling what to do', async () => {
	const emptyForm = {
		client_name: '',
		client_phone: '',
		client_whatsapp: '',
		rental_days: null,
		quote_items: [],
		event_date: '',
		valid_until: '',
		address_1: '',
		address_2: '',
		transported_by: '',
		note: ''
	};
	const errors = errorsOf(await createQuote(db, emptyForm, SALES));
	expect(Object.keys(errors).sort()).toEqual([
		'client_id',
		'client_name',
		'event_date',
		'quote_items',
		'rental_days',
		'transported_by',
		'valid_until'
	]);
	for (const message of Object.values(errors)) {
		expect(message).toMatch(/^(Escribe|Escoge|Agrega)/);
	}
});

const FORM_SEASON = { from: '2026-12-23', to: '2027-01-18' };

test('the quote form options carry the vacation seasons, and who may book in them', async () => {
	await updateVacationSeasons(db, { seasons: JSON.stringify([FORM_SEASON]) }, ADMIN);
	for (const [actor, canBook] of [
		[SALES, false],
		[MANAGER, true],
		[ADMIN, true]
	] as const) {
		expect(await getQuoteFormOptions(db, actor)).toMatchObject({
			vacationSeasons: [FORM_SEASON],
			canBookVacationSeason: canBook
		});
	}
});

test.each([ADMIN, MANAGER, SALES])(
	'%s cancels a valid quote, and the event says who',
	async (actor) => {
		const [id] = await quotesIn('VALID');
		const before = await read(id);
		expect(await cancelQuote(db, { id }, actor)).toEqual({ ok: true, id });
		const after = await read(id);
		expect(after).toMatchObject({
			state: 'CANCELLED',
			validUntil: before.validUntil,
			orderId: null
		});
		const [, event] = quoteEvents();
		expect(event).toEqual({
			action: 'CANCELLED',
			before: { 'attributes.cancelled_at': null },
			after: { 'attributes.cancelled_at': expect.any(Number) }
		});
		const entries = await getQuoteTimeline(db, id, SALES);
		expect(entries?.[0]).toMatchObject({ action: 'CANCELLED', actorUsername: actor.username });
	}
);

test('cancelling a quote keeps its address, observations, discount, validity and transport', async () => {
	const id = await fixture.quote({
		...quote1043,
		address_1: 'Calle 10',
		address_2: 'Piso 2',
		observations: 'Con montaje',
		discount_percent: 10,
		transported_by: 'CLIENT'
	});
	const before = await read(id);
	expect(await cancelQuote(db, { id }, SALES)).toEqual({ ok: true, id });
	expect(await read(id)).toEqual({ ...before, state: 'CANCELLED' });
	expect(before).toMatchObject({
		address1: 'Calle 10',
		address2: 'Piso 2',
		observations: 'Con montaje',
		discountPercent: 10,
		transportedBy: 'CLIENT'
	});
	const cancelledAt = database
		.prepare("select json_extract(attributes, '$.cancelled_at') as at from quotes where id = ?")
		.get(id);
	expect(cancelledAt).toEqual({ at: expect.any(Number) });
});

test.each(['EXPIRED', 'CONVERTED', 'CANCELLED'] as const)(
	'cancelling a %s quote is refused and writes nothing',
	async (state) => {
		const [id] = await quotesIn(state);
		const events = quoteEvents().length;
		expect(await cancelQuote(db, { id }, SALES)).toEqual(
			messageRefusal(String(cannotCancel(state, id)))
		);
		expect(quoteEvents()).toHaveLength(events);
	}
);

test('cancelling a quote that does not exist is refused', async () => {
	expect(await cancelQuote(db, { id: 99 }, SALES)).toEqual(
		messageRefusal('Esa cotización no existe')
	);
});

test('WAREHOUSE and DRIVER get a 403 cancelling', async () => {
	const [id] = await quotesIn('VALID');
	for (const actor of [WAREHOUSE, DRIVER]) {
		const refusal = await cancelQuote(db, { id }, actor).catch((caught: unknown) => caught);
		expect(isHttpError(refusal, 403)).toBe(true);
	}
});

test('a cancelled quote stays Cancelada after its validity passes, in the read and the list', async () => {
	const [id] = await quotesIn('CANCELLED');
	vi.setSystemTime(new Date('2027-03-01T15:00:00Z'));
	expect((await read(id)).state).toBe('CANCELLED');
	const page = await listQuotes(db, { from: '2026-01-01', to: '2027-12-31' }, SALES);
	expect(page.quotes.find((row) => id === row.id)?.state).toBe('CANCELLED');
});

test('a cancelled quote keeps its notes, token and printout, and is quoted again at today prices', async () => {
	const [id] = await quotesIn('VALID');
	const token = await getQuotePublicToken(db, id, SALES);
	await addNote(db, { subject: 'QUOTE', id, text: 'Pidió precio especial' }, SALES);
	await cancelQuote(db, { id }, SALES);
	expect(await getQuotePublicToken(db, id, SALES)).toBe(token);
	expect((await getQuoteDetail(db, id, SALES))?.notes).toHaveLength(1);
	expect((await getQuotePrintout(db, id, SALES))?.quote.id).toBe(id);
	expect(await getQuoteDuplicate(db, id, SALES)).toMatchObject({ source: { kind: 'QUOTE', id } });
});
