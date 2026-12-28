import { readFileSync } from 'node:fs';
import type { DatabaseSync } from 'node:sqlite';
import { beforeEach, expect, test } from 'vitest';
import { rolesSchema } from '../actor';
import { publicTokenSchema } from '../public-token';
import { verifyPassword } from '../password';
import { receivableLine } from '#lib/dispatch.ts';
import { calculateOrderTotals } from '#lib/orders.ts';
import { createMemoryD1 } from './memory-d1';
import { MANAGER } from './fixture';
import { openWeek } from '../services/payroll';
import { getCashBook, movementSchema } from '../services/cash';
import { getCashStatement, listHandovers, listHoldingPeople } from '../services/cash-handovers';
import { SETTING_SCHEMAS } from '../setting-schemas';
import { checkDigitOf, contactAttributesSchema, isAutoDocument } from '../services/contacts';
import { employeeAttributesSchema } from '../services/employees';
import { countDetailsSchema, listCountSheet } from '../services/inventory';
import {
	deliveryAttributesSchema,
	orderAttributesSchema,
	getOrderDetail,
	pickupAttributesSchema
} from '../services/orders';
import { clientAttributesSchema, orderItemsSchema } from '../services/priced-documents';
import { quoteAttributesSchema } from '../services/quotes';
import { getReceivableDetail, getReceivablePrintout } from '../services/receivables';

const catalog = readFileSync('scripts/catalog.sql', 'utf8');
const sampleData = readFileSync('scripts/sample-data.sql', 'utf8');

let database: DatabaseSync;

beforeEach(() => {
	({ database } = createMemoryD1());
	database.exec(catalog);
	database.exec(sampleData);
});

function readAll(table: string) {
	return database.prepare(`select * from ${table} order by id`).all();
}

test('inserts no product but the retired «Silla Rimax», on no order', () => {
	const { database: catalogOnly } = createMemoryD1();
	catalogOnly.exec(catalog);
	const catalogNames = catalogOnly.prepare('select name from products').all();
	const added = readAll('products').filter(
		(product) => !catalogNames.some((each) => each.name === product.name)
	);
	expect(added.map((product) => [product.name, product.active])).toEqual([['Silla Rimax', 0]]);
	const onOrders = database
		.prepare("select 1 from orders, json_each(order_items) where value ->> 'name' = 'Silla Rimax'")
		.all();
	expect(onOrders).toEqual([]);
});

test('every line and count names a catalog product, so none is dropped', () => {
	const linedNames = [...sampleData.matchAll(/\["([^"]+)",\d+/g)].map((match) => match[1]);
	const countedNames = [...sampleData.matchAll(/'name', '([^']+)'/g)].map((match) => match[1]);
	const names = new Set([...linedNames, ...countedNames]);
	expect(names.size).toBeGreaterThan(10);
	const isProduct = database.prepare('select 1 from products where name = ?');
	expect([...names].filter((name) => undefined === isProduct.get(name))).toEqual([]);
});

test('the catalog products the orders use get stock', () => {
	const stock = database
		.prepare(
			"select name, total_quantity from products where name in ('Sillas Tiffany', 'Mesas Redondas') order by name"
		)
		.all();
	expect(stock).toEqual([
		{ name: 'Mesas Redondas', total_quantity: 60 },
		{ name: 'Sillas Tiffany', total_quantity: 800 }
	]);
});

test('loads clients, two transporters, a decorator, one banned, the other etiquetas and a US number', () => {
	const contacts = database
		.prepare(
			'select * from contacts where id not in (select contact_id from employees) order by id'
		)
		.all();
	expect(contacts.map((contact) => [contact.full_name, contact.phone, contact.labels])).toEqual([
		['Luz Marina Restrepo', '573104428890', '[]'],
		['Jorge Iván Betancur', '573007712043', '["BANNED"]'],
		['Wilson Muñoz', '573119085512', '["TRANSPORTER"]'],
		['Paula Andrea Ríos', '573125557788', '["DECORATOR"]'],
		['Emily Carter', '13055550142', '[]'],
		['Diana Zuluaga', '573006152290', '[]'],
		['Carolina Gómez Vélez', '573128904417', '[]'],
		['Salón de Eventos Villa Fernanda', '573046671230', '[]'],
		['Andrés Felipe Cano', '573215508842', '[]'],
		['Colegio Monte Verde', '573017733905', '[]'],
		['Beatriz Elena Ochoa', '573164420981', '[]'],
		['Juan Camilo Arbeláez', '573105549217', '[]'],
		['Hernán Darío Zapata', '573122268804', '["TRANSPORTER"]'],
		['Sebastián Mejía', '573137724518', '["WAITER"]'],
		['Valentina Arango', '573158841203', '["WEDDING_PLANNER"]'],
		['Mateo Londoño', '573176630492', '["BARISTA","BARTENDER"]'],
		['Natalia Cardona', '573189952074', '["BARISTA"]'],
		['Postobón S.A.', '576045765100', '[]'],
		['Mayra Castaño', null, '[]'],
		['Daniela Ospina', '573014456720', '[]']
	]);
	database.exec(readFileSync('scripts/settings-defaults.sql', 'utf8'));
	const setting = database
		.prepare("select value from settings where key = 'CONTACTS_LABELS'")
		.get();
	const known = SETTING_SCHEMAS.CONTACTS_LABELS.parse(setting?.value).map(({ key }) => key);
	for (const contact of contacts) {
		const labels = JSON.parse(String(contact.labels)) as string[];
		expect(
			labels.every((key) => known.includes(key)),
			String(contact.full_name)
		).toBe(true);
		const attributes = JSON.parse(String(contact.attributes));
		expect(contactAttributesSchema.safeParse(attributes).success, String(contact.full_name)).toBe(
			true
		);
	}
});

test("four contacts' remarks load as their notas, signed by system", () => {
	const notes = database
		.prepare(
			`select contacts.full_name, notes.body, notes.attributes from notes
			join contacts on contacts.id = notes.entity_id where notes.entity_type = 'CONTACT'
			order by notes.id`
		)
		.all();
	expect(notes).toEqual([
		{
			full_name: 'Luz Marina Restrepo',
			body: 'Prefiere que lo llamen después de las 2',
			attributes: '{}'
		},
		{
			full_name: 'Paula Andrea Ríos',
			body: 'Arreglos florales y centros de mesa',
			attributes: '{}'
		},
		{ full_name: 'Sebastián Mejía', body: 'Trae su propio uniforme', attributes: '{}' },
		{ full_name: 'Mateo Londoño', body: 'Coctelería y estación de café', attributes: '{}' }
	]);
});

test("the corrected expense's remark loads as its nota, never in its attributes", () => {
	const notes = database
		.prepare(`select entity_id, body, created_by from notes where entity_type = 'CASH_MOVEMENT'`)
		.all();
	expect(notes).toEqual([{ entity_id: 15, body: 'El valor era $85.000', created_by: 'system' }]);
	const withNotes = database
		.prepare("select id from cash_movements where json_type(attributes, '$.notes') is not null")
		.all();
	expect(withNotes).toEqual([]);
});

test("orders' remarks load as their notas, never in their attributes; quotes' as their observaciones", () => {
	const notes = database
		.prepare(`select entity_id, body from notes where entity_type = 'ORDER' order by entity_id`)
		.all();
	expect(notes.map((note) => note.entity_id)).toEqual([
		1003, 1006, 1007, 1017, 1034, 1043, 1047, 1051, 1075, 1076, 1077
	]);
	expect(notes[5].body).toBe(
		'Entrar por el portón de servicio. Llamar 30 minutos antes de llegar.'
	);
	const withNotes = database
		.prepare(
			`select id from orders where json_type(attributes, '$.notes') is not null
			union all select id from quotes where json_type(attributes, '$.notes') is not null`
		)
		.all();
	expect(withNotes).toEqual([]);
	const quote = database.prepare('select attributes from quotes where id = 2').get();
	expect(JSON.parse(String(quote?.attributes))).toEqual({
		observations: 'Llevar a la portería 3; preguntar por Juliana Ríos.',
		transported_by: 'COMPANY',
		valid_until: '2026-10-10'
	});
});

test('a second run duplicates nothing and keeps an edit', () => {
	database.exec(
		"update products set rental_price = 3000, total_quantity = 790 where name = 'Sillas Tiffany'"
	);
	database.exec("update users set password_hash = 'set-by-admin' where username = 'gerente'");
	database.exec('update orders set rental_days = 3 where id = 1043');
	const tables = () => [
		readAll('products'),
		readAll('contacts'),
		readAll('notes'),
		readAll('employees'),
		readAll('users'),
		readAll('timesheets'),
		readAll('orders'),
		readAll('quotes')
	];
	const before = tables();
	database.exec(sampleData);
	expect(tables()).toEqual(before);
});

test('loads a login per role, each on its employee, with no password', async () => {
	const logins = database
		.prepare(
			`select users.*, contacts.full_name from users
			join employees on employees.id = users.employee_id
			join contacts on contacts.id = employees.contact_id order by users.id`
		)
		.all();
	expect(logins.map((login) => [login.username, login.roles, login.full_name])).toEqual([
		['gerente', '["MANAGER"]', 'Gloria Patricia Arango'],
		['representante', '["SALES"]', 'Natalia Cardona'],
		['bodega', '["WAREHOUSE"]', 'Jhon Fredy Osorio'],
		['conductor', '["DRIVER"]', 'Luis Alberto Mejía']
	]);
	for (const login of logins) {
		expect(rolesSchema.safeParse(JSON.parse(String(login.roles))).success).toBe(true);
		const stored = {
			hash: String(login.password_hash),
			salt: String(login.password_salt),
			iterations: Number(login.password_iterations)
		};
		expect(await verifyPassword(String(login.username), 'pepper', stored)).toBe(false);
	}
});

test('every row is created by system and writes no events', () => {
	const tables = [
		'products',
		'contacts',
		'employees',
		'users',
		'timesheets',
		'orders',
		'cash_movements',
		'quotes',
		'receivables',
		'notes'
	];
	for (const row of tables.flatMap(readAll)) {
		expect([row.created_by, row.updated_by]).toEqual(['system', 'system']);
	}
	expect(database.prepare('select count(*) as count from events').get()).toEqual({ count: 0 });
});

test('loads five employees on their own contacts: four employed with a login, one who left', () => {
	const employees = database
		.prepare(
			`select employees.attributes, contacts.document_id, users.username from employees
			join contacts on contacts.id = employees.contact_id
			left join users on users.employee_id = employees.id order by employees.id`
		)
		.all();
	expect(employees).toHaveLength(5);
	const isEmployed = employees.map((employee) => {
		const attributes = employeeAttributesSchema.parse(JSON.parse(String(employee.attributes)));
		expect(isAutoDocument(String(employee.document_id))).toBe(false);
		return null === attributes.employment.at(-1)?.end;
	});
	expect(isEmployed).toEqual([true, true, true, true, false]);
	expect(employees.map((employee) => employee.username)).toEqual([
		'gerente',
		'representante',
		'bodega',
		'conductor',
		null
	]);
});

test('punches the four from Saturday 10 to Sunday 18 October 2026 but Thursday 15', () => {
	const days = database
		.prepare(
			'select work_date, count(distinct employee_id) as employees from timesheets group by work_date order by work_date'
		)
		.all();
	expect(days.map((day) => day.work_date)).toEqual([
		'2026-10-10',
		'2026-10-11',
		'2026-10-12',
		'2026-10-13',
		'2026-10-14',
		'2026-10-16',
		'2026-10-17',
		'2026-10-18'
	]);
	const punched = database.prepare('select count(distinct employee_id) as count from timesheets');
	expect(punched.get()).toEqual({ count: 4 });
	expect(readAll('payroll_runs')).toEqual([]);
});

test("the week of 12 October's settlement fills each of the seven hours rows", async () => {
	const { db, database: memory } = createMemoryD1();
	memory.exec(readFileSync('scripts/settings-defaults.sql', 'utf8'));
	memory.exec(catalog);
	memory.exec(sampleData);
	const employees = (await openWeek(db, { employeeId: null, week: '2026-10-12' }, MANAGER))
		?.employees;
	expect(employees).toHaveLength(4);
	const weeks = await Promise.all(
		(employees ?? []).map(({ id }) => openWeek(db, { employeeId: id, week: '2026-10-12' }, MANAGER))
	);
	const filled = weeks
		.flatMap((week) => week?.draft?.earnings ?? [])
		.filter((earning) => (earning.derivedQty ?? 0) > 0)
		.map((earning) => earning.concept);
	expect([...new Set(filled)].sort()).toEqual([
		'HOLIDAY_NIGHT_SURCHARGE',
		'HOLIDAY_OVERTIME_DAY',
		'HOLIDAY_OVERTIME_NIGHT',
		'HOLIDAY_SURCHARGE',
		'NIGHT_SURCHARGE',
		'OVERTIME_DAY',
		'OVERTIME_NIGHT'
	]);
});

function parseOrder(order: Record<string, unknown>) {
	return {
		client: clientAttributesSchema.parse(JSON.parse(String(order.client_attributes))),
		delivery: deliveryAttributesSchema.parse(JSON.parse(String(order.delivery_attributes))),
		pickup: pickupAttributesSchema.parse(JSON.parse(String(order.pickup_attributes))),
		items: orderItemsSchema.parse(JSON.parse(String(order.order_items))),
		attributes: orderAttributesSchema.parse(JSON.parse(String(order.attributes)))
	};
}

test("loads the Design Brief's #1043 and #1051, #1047 delivered, and enough for a third page", () => {
	const orders = readAll('orders');
	expect(orders).toHaveLength(55);
	expect(new Set(orders.map((order) => order.status)).size).toBe(7);
	expect(orders.every((order) => 0 === order.has_incident)).toBe(true);
	expect(readAll('incidents')).toEqual([]);
	const byId = (id: number) => orders.find((order) => id === order.id) ?? {};
	expect([1043, 1047, 1051].map((id) => byId(id).status)).toEqual([
		'CONFIRMED',
		'DELIVERED',
		'CONFIRMED'
	]);
	const [order1043, order1051] = [byId(1043), byId(1051)].map(parseOrder);
	expect(order1043.client.name).toBe('Luz Marina Restrepo');
	expect(order1043.items.map((item) => item.line_total)).toEqual([1440000, 216000, 235200]);
	expect(order1051.delivery).toMatchObject({
		method: 'CLIENT_PICKUP',
		time: '08:00',
		carrier: null
	});
	expect(order1051.pickup).toMatchObject({
		method: 'EXTERNAL_CARRIER',
		carrier: { name: 'Wilson Muñoz', phone: '573119085512' }
	});
});

test('a client with only a WhatsApp username and one with both, each with an order that froze them', () => {
	const contacts = database
		.prepare(
			'select id, phone, whatsapp, document_id from contacts where whatsapp is not null order by id'
		)
		.all();
	expect(contacts.map(({ phone, whatsapp }) => [phone, whatsapp])).toEqual([
		[null, 'MayC47'],
		['573014456720', 'DaniOspina']
	]);
	expect(isAutoDocument(String(contacts[0].document_id))).toBe(true);
	const clients = contacts.map((contact) => {
		const order = database
			.prepare('select client_attributes from orders where client_id = ?')
			.get(Number(contact.id));
		return clientAttributesSchema.parse(JSON.parse(String(order?.client_attributes)));
	});
	expect(clients).toEqual([
		{ name: 'Mayra Castaño', phone: null, whatsapp: 'MayC47' },
		{ name: 'Daniela Ospina', phone: '573014456720', whatsapp: 'DaniOspina' }
	]);
});

test('every order passes the Zod schemas, points to real rows and follows the totals formula', () => {
	for (const order of readAll('orders')) {
		const { items, delivery, pickup } = parseOrder(order);
		const totals = calculateOrderTotals({
			lines: items,
			rentalDays: Number(order.rental_days),
			discount: { percent: parseOrder(order).attributes.discount_percent ?? 0 },
			transportCost: Number(order.transport_cost)
		});
		expect(items.map((item) => item.line_total)).toEqual(totals.lineTotals);
		expect([order.items_total, order.order_total]).toEqual([totals.itemsTotal, totals.orderTotal]);
		expect(parseOrder(order).attributes.discount ?? 0).toBe(totals.discount);
		expect(publicTokenSchema.safeParse(order.public_token).success).toBe(true);
		const client = database
			.prepare('select full_name from contacts where id = ?')
			.get(Number(order.client_id));
		expect(client?.full_name).toBe(parseOrder(order).client.name);
		for (const carrier of [delivery.carrier, pickup.carrier].filter((each) => null !== each)) {
			const row = database.prepare('select labels from contacts where id = ?').get(carrier.id);
			expect(row?.labels).toBe('["TRANSPORTER"]');
		}
		for (const item of items) {
			const product = database
				.prepare('select name, rental_price from products where id = ?')
				.get(item.product_id);
			expect(product).toEqual({ name: item.name, rental_price: item.list_price });
		}
	}
});

test('every trip falls from 1 to 18 October, each status as if today were Wednesday 14', () => {
	const today = '2026-10-14';
	for (const order of readAll('orders')) {
		const [delivery, pickup] = [String(order.delivery_date), String(order.pickup_date)];
		expect(['2026-10-01' <= delivery, delivery <= pickup, pickup <= '2026-10-18']).toEqual([
			true,
			true,
			true
		]);
		const fits = {
			CONFIRMED: today <= delivery,
			PICKED: today <= delivery,
			OUT_FOR_DELIVERY: today === delivery,
			DELIVERED: delivery <= today && today <= pickup,
			OUT_FOR_PICKUP: today === pickup,
			COMPLETED: pickup <= today,
			CANCELLED: true
		}[String(order.status)];
		expect(fits, String(order.id)).toBe(true);
	}
});

function openSeededD1() {
	const { db, database: memory } = createMemoryD1();
	memory.exec(readFileSync('scripts/settings-defaults.sql', 'utf8'));
	memory.exec(catalog);
	memory.exec(sampleData);
	return db;
}

test('loads counts in every state, each details parsed by the service schema', async () => {
	const counts = readAll('product_counts');
	for (const count of counts) {
		expect(countDetailsSchema.safeParse(JSON.parse(String(count.details))).success).toBe(true);
	}
	const logins = readAll('users').map((user) => user.username);
	expect(counts.every((count) => logins.includes(count.created_by))).toBe(true);
	const reviewed = counts.filter((count) => 'PENDING' !== count.status);
	expect(reviewed.every((count) => count.reviewed_by && count.reviewed_at)).toBe(true);
	const gerente = { ...MANAGER, username: 'gerente' };
	const { pageCount } = await listCountSheet(openSeededD1(), {}, gerente);
	const pages = await Promise.all(
		Array.from({ length: pageCount }, (_, index) =>
			listCountSheet(openSeededD1(), { page: index + 1 }, gerente)
		)
	);
	const products = pages.flatMap((page) => page.products);
	const row = (name: string) => products.find((product) => product.name === name);
	expect(row('Sillas Tiffany')).toMatchObject({ approved: { quantity: 796 }, tap: 'count' });
	expect(row('Copas para Vino Tinto')).toMatchObject({
		pending: { quantity: 897, isOwn: true },
		tap: 'review'
	});
	expect(row('Samovares 12 Litros')).toMatchObject({ isRejected: true, approved: null });
	expect(products.filter((product) => product.pending)).toHaveLength(2);
	expect(readAll('payroll_runs')).toEqual([]);
});

async function moneyOf(db: D1Database, id: number) {
	const order = await getOrderDetail(db, id, MANAGER);
	return Object.fromEntries((order?.money.rows ?? []).map((row) => [row.kind, row.amount]));
}

test('#1043 is paid $500.000 of $1.976.640 and holds a $200.000 deposit', async () => {
	expect(await moneyOf(openSeededD1(), 1043)).toMatchObject({
		paid: 500000,
		balance: 1476640,
		depositReceived: 200000
	});
});

test('#1009, paid in two, and #1012, its deposit given back, owe and hold nothing', async () => {
	const db = openSeededD1();
	for (const id of [1009, 1012]) {
		const money = await moneyOf(db, id);
		expect([money.balance, money.depositReceived], String(id)).toEqual([0, 0]);
	}
});

test('every movement passes its Zod schema, each sign numbered 1, 2, 3… with one offset', () => {
	const movements = readAll('cash_movements');
	for (const movement of movements) {
		const parsed = movementSchema.safeParse({
			...movement,
			attributes: JSON.parse(String(movement.attributes))
		});
		expect(parsed.success, String(movement.id)).toBe(true);
	}
	for (const isInflow of [true, false]) {
		const numbers = movements
			.filter((movement) => isInflow === Number(movement.amount) > 0)
			.map((movement) => movement.receipt_number);
		expect(numbers).toEqual(numbers.map((_, index) => index + 1));
	}
	const concepts = new Set(movements.map((movement) => movement.concept));
	expect(concepts.has('PAYROLL')).toBe(false);
	expect(concepts.size).toBe(7);
	const offset = movements.find((movement) => null !== movement.reverses_id);
	const original = movements.find((movement) => offset?.reverses_id === movement.id);
	expect([original?.concept, original?.amount]).toEqual([offset?.concept, -Number(offset?.amount)]);
	const carrier = movements.find((movement) => 'CARRIER_PAYMENT' === movement.concept);
	expect(carrier?.entity_id).toBe(1051);
});

function parseQuote(quote: Record<string, unknown>) {
	return {
		client: clientAttributesSchema.parse(JSON.parse(String(quote.client_attributes))),
		items: orderItemsSchema.parse(JSON.parse(String(quote.quote_items))),
		attributes: quoteAttributesSchema.parse(JSON.parse(String(quote.attributes)))
	};
}

test('every quote passes the Zod schemas and follows the totals formula, «por acordar» as 0', () => {
	for (const quote of readAll('quotes')) {
		const { items } = parseQuote(quote);
		const totals = calculateOrderTotals({
			lines: items,
			rentalDays: Number(quote.rental_days),
			discount: { percent: parseQuote(quote).attributes.discount_percent ?? 0 },
			transportCost: Number(quote.transport_cost ?? 0)
		});
		expect(items.map((item) => item.line_total)).toEqual(totals.lineTotals);
		expect([quote.items_total, quote.quote_total]).toEqual([totals.itemsTotal, totals.orderTotal]);
		expect(parseQuote(quote).attributes.discount ?? 0).toBe(totals.discount);
		expect(publicTokenSchema.safeParse(quote.public_token).success).toBe(true);
	}
	const tokens = readAll('quotes').map((quote) => quote.public_token);
	expect(new Set(tokens).size).toBe(tokens.length);
});

test("loads Postobón's open #1 and expired #2, and #3 converted into #1043 with its lines", () => {
	const [first, second, third] = readAll('quotes');
	const postobon = database
		.prepare("select id, document_id from contacts where full_name = 'Postobón S.A.'")
		.get();
	expect(isAutoDocument(String(postobon?.document_id))).toBe(false);
	expect([first.client_id, second.client_id]).toEqual([postobon?.id, postobon?.id]);
	expect(first).toMatchObject({ order_id: null, event_date: '2026-12-12' });
	expect(parseQuote(first).attributes.valid_until).toBe('2027-12-31');
	expect(parseQuote(first).attributes.address_1).toBeDefined();
	expect(second).toMatchObject({ order_id: null, event_date: null });
	expect(parseQuote(second).attributes.valid_until).toBe('2026-10-10');
	expect(second.transport_cost).toBeNull();
	const secondItems = parseQuote(second).items;
	expect(secondItems.map((item) => item.name)).toContain('Silla Rimax');
	expect(secondItems.some((item) => item.unit_price < item.list_price)).toBe(true);
	const order1043 = readAll('orders').find((order) => 1043 === order.id) ?? {};
	expect(third).toMatchObject({ order_id: 1043, quote_total: 1976640 });
	expect(parseQuote(third).items).toEqual(parseOrder(order1043).items);
});

test("Nº 4794 groups Postobón's #1060 and #1061 and is unpaid", async () => {
	const receivable = await getReceivableDetail(openSeededD1(), 4794, MANAGER);
	expect(receivable).toMatchObject({
		paymentTerms: 'Contado',
		client: { name: 'Postobón S.A.', documentId: '890903939-5' },
		total: 2390000,
		paid: 0,
		balance: 2390000
	});
	expect(receivable?.orders.map((order) => order.id)).toEqual([1060, 1061]);
	expect(receivable?.payments).toEqual([]);
});

test('#1060 and #1061 read Nº 4794 and their own Saldo, adding up to its balance, and #1072 none', async () => {
	const db = openSeededD1();
	const [first, second, unbilled] = await Promise.all(
		[1060, 1061, 1072].map((id) => moneyOf(db, id))
	);
	expect([first.receivable, second.receivable]).toEqual([null, null]);
	expect(Number(first.balance) + Number(second.balance)).toBe(2390000);
	expect(unbilled).not.toHaveProperty('receivable');
});

test("#1072 is Postobón's too, COMPLETED and unbilled", () => {
	const orders = readAll('orders');
	const [billed, unbilled] = [1060, 1072].map((id) => orders.find((order) => id === order.id));
	expect(unbilled).toMatchObject({ status: 'COMPLETED', receivable_id: null });
	expect(unbilled?.client_id).toBe(billed?.client_id);
});

test("Nº 4795 bills Postobón's cancelled #1073 alone, paid on it: «Anulada», and #1073 is owed it", async () => {
	const db = openSeededD1();
	const receivable = await getReceivableDetail(db, 4795, MANAGER);
	expect(receivable).toMatchObject({ total: 0, paid: 770000, balance: 0, isVoid: true });
	expect(receivable?.orders).toEqual([expect.objectContaining({ id: 1073, isCancelled: true })]);
	expect(receivable?.payments).toMatchObject([{ id: 18, orderId: 1073, amount: 770000 }]);
	const { entries } = await getCashBook(db, { from: '2026-10-12', to: '2026-10-12' }, MANAGER);
	expect(entries).toMatchObject([{ id: 18, orderId: 1073, receivableId: 4795 }]);
	const order = await getOrderDetail(db, 1073, MANAGER);
	expect(order).toMatchObject({ status: 'CANCELLED', receivableId: 4795 });
	expect(await moneyOf(db, 1073)).toMatchObject({ owedToClient: 770000, receivable: null });
});

test("Nº 4796 bills Postobón's CONFIRMED #1074 alone, with its advance paid on the order", async () => {
	const db = openSeededD1();
	const receivable = await getReceivableDetail(db, 4796, MANAGER);
	expect(receivable).toMatchObject({
		total: 1115000,
		paid: 300000,
		balance: 815000,
		isVoid: false
	});
	expect(receivable?.orders.map((order) => order.id)).toEqual([1074]);
	const printout = await getReceivablePrintout(db, 4796, MANAGER);
	expect(printout).toMatchObject({ paid: 300000, balance: 815000 });
	const order = await getOrderDetail(db, 1074, MANAGER);
	expect(order).toMatchObject({ status: 'CONFIRMED', receivableId: 4796 });
	expect(order && receivableLine(order)).toBe('Entregar cuenta de cobro Nº 4796');
});

test('the next cuenta after a second run is Nº 4797, with nothing duplicated', () => {
	database.exec(sampleData);
	expect(readAll('receivables')).toHaveLength(3);
	expect(
		database.prepare("select seq from sqlite_sequence where name = 'receivables'").get()
	).toEqual({ seq: 4796 });
});

test('a second run keeps an order taken out of Nº 4794', () => {
	database.exec('update orders set receivable_id = null where id = 1061');
	database.exec(sampleData);
	const order = readAll('orders').find((row) => 1061 === row.id);
	expect(order?.receivable_id).toBeNull();
});

test('twenty-two entregas fill one page of October, and Luis and Natalia still hold some cash', async () => {
	const db = openSeededD1();
	const list = await listHandovers(db, { from: '2026-10-01', to: '2026-10-31' }, MANAGER);
	expect(list).toMatchObject({ count: 22, pageCount: 1 });
	expect(list.totals).toEqual({ amount: 1_715_000, depositsAmount: 400_000, total: 2_115_000 });
	expect(list.handovers.filter((handover) => null === handover.receiver)).toHaveLength(1);
	const holding = await listHoldingPeople(db, MANAGER);
	expect(holding).toEqual({
		depositsToReturn: 250_000,
		people: [
			expect.objectContaining({
				name: 'Luis Alberto Mejía',
				balance: 120_400,
				lastHandoverDate: '2026-10-14'
			}),
			expect.objectContaining({
				name: 'Natalia Cardona',
				balance: 160_000,
				lastHandoverDate: '2026-10-15'
			})
		],
		allows: { record: null, count: null }
	});
});

test("Natalia's envelope opens on her last entrega, then her two December deposits", async () => {
	const db = openSeededD1();
	const natalia = database
		.prepare(
			"select employees.id from employees join contacts on contacts.id = employees.contact_id where contacts.document_id = '1037598420'"
		)
		.get();
	const statement = await getCashStatement(db, { employee_id: natalia?.id }, MANAGER);
	expect(statement).toMatchObject({
		anchor: { kind: 'HANDOVER', date: '2026-10-15', counterpart: 'Gloria Patricia Arango' },
		opening: 60_000,
		closing: 160_000
	});
	expect(statement?.lines.find(({ kind }) => 'DEPOSITS_RECEIVED' === kind)?.rows).toMatchObject([
		{ text: 'Depósito del pedido #1025 – Carolina Gómez Vélez', amount: 50_000 },
		{ text: 'Depósito del pedido #1027 – Diana Zuluaga', amount: 50_000 }
	]);
});

test("the sample NITs carry their dígito de verificación, DIAN's for their number", () => {
	const nits = readAll('contacts')
		.map((contact) => String(contact.document_id))
		.filter((documentId) => /-\d$/.test(documentId));
	expect(nits).toHaveLength(3);
	for (const nit of nits) {
		const [number, checkDigit] = nit.split('-');
		expect(checkDigitOf(number)).toBe(checkDigit);
	}
});
