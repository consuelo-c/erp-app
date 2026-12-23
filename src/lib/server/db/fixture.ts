import { readFileSync } from 'node:fs';
import { getTodaysDate } from '#lib/datetime.ts';
import { readTripTimeKind } from '#lib/franja.ts';
import { nextOperationalStatus, type OperationalStatus } from '#lib/orders.ts';
import type { Role } from '#lib/roles.ts';
import type { Actor } from '../actor';
import { auditedInsert, auditedUpdate, nowInSeconds } from '../audit';
import type { SaveResult } from '../result';
import { recordLinkedMovement, type CashConcept } from '../services/cash';
import { createContact, getContact, updateContact } from '../services/contacts';
import { createEmployee } from '../services/employees';
import { countDetailsSchema, type ProductCountStatus } from '../services/inventory';
import { createLogin, getLogin } from '../services/logins';
import {
	advanceOrder,
	cancelOrder,
	convertQuote,
	getOrder,
	rescheduleTrips,
	type OrderStatus
} from '../services/orders';
import { setStock, STOCK_FIXED } from '../services/stock';
import { recordPayment } from '../services/payments';
import { payRun, saveDraft } from '../services/payroll';
import { createProduct, getProduct, updateProduct } from '../services/products';
import { createQuote } from '../services/quotes';
import { issueReceivable } from '../services/receivables';
import { createMemoryD1 } from './memory-d1';

type Fields = Record<string, unknown>;

type OrderFields = Fields & {
	status?: OrderStatus;
	cancelledFrom?: 'CONFIRMED' | 'PICKED' | 'OUT_FOR_DELIVERY';
	reason?: string;
	force?: boolean;
};

type EmployeeFields = Fields & { roles: Role[]; username?: string; password?: string };

export const TEST_PEPPER = 'test-pepper';

export const TEST_PASSWORD = 'clave-de-prueba';

const DEFAULT_RENTAL_PRICE = 10_000;

const DEFAULT_VALID_UNTIL = '2099-12-31';

const DEFAULT_QUOTE_EVENT_DATE = '2030-06-15';

const DEFAULT_TRIP = { time: '08:00', address_1: 'Calle 10 # 43-12' };

export function actorWith(...roles: Role[]): Actor {
	return { username: roles.join('-').toLowerCase(), employeeId: null, roles, kind: 'user' };
}

export const ADMIN = actorWith('ADMIN');
export const MANAGER = actorWith('MANAGER');
export const SALES = actorWith('SALES');
export const WAREHOUSE = actorWith('WAREHOUSE');
export const DRIVER = actorWith('DRIVER');

type Context = { db: D1Database; next: () => number };

function savedId(builder: string, result: SaveResult<{ id: number }>): number {
	if (!result.ok) {
		const { message, ...details } = result;
		throw new Error(`${builder}() was refused: ${message} ${JSON.stringify(details)}`);
	}
	return result.id;
}

async function contact({ db, next }: Context, fields: Fields = {}): Promise<number> {
	const number = next();
	const defaults = {
		full_name: `Contacto ${number}`,
		phone: `300${String(number).padStart(7, '0')}`,
		document_id: String(10_000_000 + number)
	};
	return savedId('contact', await createContact(db, { ...defaults, ...fields }, MANAGER));
}

async function product({ db, next }: Context, fields: Fields = {}): Promise<number> {
	const defaults = {
		name: `Producto ${next()}`,
		category: 'CHAIRS_TABLES',
		rental_price: String(DEFAULT_RENTAL_PRICE),
		total_quantity: '100',
		active: 'on'
	};
	return savedId('product', await createProduct(db, { ...defaults, ...fields }, MANAGER));
}

type Client = { client_id: number | null; client_name: string };

async function clientOf(context: Context, fields: Fields): Promise<Client> {
	if (null === fields.client_id) {
		return { client_id: null, client_name: `Cliente nuevo ${context.next()}` };
	}
	const clientId = 'number' === typeof fields.client_id ? fields.client_id : await contact(context);
	const client = await getContact(context.db, clientId, MANAGER);
	return { client_id: clientId, client_name: client?.fullName ?? '' };
}

async function defaultLines(context: Context): Promise<Fields[]> {
	const productId = await product(context);
	return [{ product_id: productId, qty: 1, unit_price: DEFAULT_RENTAL_PRICE }];
}

async function quote(context: Context, fields: Fields = {}): Promise<number> {
	const defaults = {
		...(await clientOf(context, fields)),
		event_date: DEFAULT_QUOTE_EVENT_DATE,
		valid_until: DEFAULT_VALID_UNTIL,
		rental_days: 1,
		quote_items: fields.quote_items ?? (await defaultLines(context)),
		transported_by: 'COMPANY'
	};
	return savedId('quote', await createQuote(context.db, { ...defaults, ...fields }, MANAGER));
}

async function advanceTo(
	{ db }: Context,
	id: number,
	target: OperationalStatus | 'CONFIRMED'
): Promise<void> {
	for (;;) {
		const current = await getOrder(db, id, MANAGER);
		if (null === current) {
			throw new Error(`advanceTo(): order ${id} not found`);
		}
		if (target === current.status) {
			return;
		}
		const to = nextOperationalStatus({
			from: current.status,
			deliveryMethod: current.delivery.method,
			returnMethod: current.pickup.method
		});
		if (null === to) {
			throw new Error(`advanceTo() can't reach ${target} from ${current.status} by its methods`);
		}
		savedId('advanceTo', await advanceOrder(db, { id, status: to }, MANAGER));
	}
}

async function quoteFor(context: Context, order: Fields): Promise<number> {
	const { client_id, client_name, client_phone, client_whatsapp } = order;
	const client = { client_id, client_name, client_phone, client_whatsapp };
	return quote(context, {
		...client,
		quote_items: order.order_items,
		rental_days: order.rental_days
	});
}

type Conversion = { order: Fields; force: boolean };

async function convert(context: Context, { order: input, force }: Conversion): Promise<number> {
	const client = await clientOf(context, input);
	const lines = input.order_items ?? (await defaultLines(context));
	const defaults = {
		...client,
		event_date: '2030-06-15',
		delivery_date: '2030-06-14',
		pickup_date: '2030-06-16',
		rental_days: 1,
		delivery_attributes: { ...DEFAULT_TRIP, method: 'COMPANY_DELIVERY' },
		pickup_attributes: { ...DEFAULT_TRIP, method: 'COMPANY_PICKUP' },
		order_items: lines,
		transport_cost: 0,
		deposit_amount: 0
	};
	const order = { ...defaults, ...input };
	const quoteId = await quoteFor(context, order);
	const conversion = { quote: quoteId, order: withFranjaTimes(order), force };
	const id = savedId('order', await convertQuote(context.db, conversion, MANAGER));
	await setExactTimes(context.db, id, order);
	return id;
}

type TripKey = 'delivery_attributes' | 'pickup_attributes';

const TRIP_KEYS: TripKey[] = ['delivery_attributes', 'pickup_attributes'];

function exactTimeOf(order: Fields, key: TripKey): string | null {
	const time = (order[key] as Fields | undefined)?.time;
	const trip = { time: 'string' === typeof time ? time : null };
	return 'EXACT' === readTripTimeKind(trip) ? trip.time : null;
}

function withFranjaTimes(order: Fields): Fields {
	const franjaTrips = TRIP_KEYS.map((key) =>
		null === exactTimeOf(order, key) ? {} : { [key]: { ...(order[key] as Fields), time: '08:00' } }
	);
	return Object.assign({}, order, ...franjaTrips);
}

async function setExactTimes(db: D1Database, id: number, order: Fields): Promise<void> {
	const [delivery, pickup] = TRIP_KEYS.map((key) => exactTimeOf(order, key));
	if (null === delivery && null === pickup) {
		return;
	}
	const times = { id, delivery_time: delivery ?? undefined, pickup_time: pickup ?? undefined };
	savedId('setExactTimes', await rescheduleTrips(db, times, MANAGER));
}

async function order(context: Context, fields: OrderFields = {}): Promise<number> {
	const {
		status = 'CONFIRMED',
		cancelledFrom = 'CONFIRMED',
		reason = 'El cliente canceló',
		force = true,
		...input
	} = fields;
	const id = await convert(context, { order: input, force });
	if ('CANCELLED' !== status) {
		await advanceTo(context, id, status);
		return id;
	}
	await advanceTo(context, id, cancelledFrom);
	savedId('order', await cancelOrder(context.db, { id, reason }, MANAGER));
	return id;
}

type Edit = { id: number; changes: Fields; actor: Actor };

function asPosted(values: Record<string, string | number | null>): Record<string, string> {
	return Object.fromEntries(
		Object.entries(values).map(([key, value]) => [key, null === value ? '' : String(value)])
	);
}

async function editContact({ db }: Context, { id, changes, actor }: Edit): Promise<void> {
	const current = await getContact(db, id, MANAGER);
	if (null === current) {
		throw new Error(`editContact(): contact ${id} not found`);
	}
	const typed = asPosted({
		phone: current.phone,
		whatsapp: current.whatsapp,
		full_name: current.fullName,
		document_id: current.documentId,
		email: current.email,
		address_1: current.address1,
		address_2: current.address2,
		bank_account: current.bankAccount
	});
	const form = { id, ...typed, labels: current.labels, ...changes };
	savedId('editContact', await updateContact(db, form, actor));
}

async function editProduct({ db }: Context, { id, changes, actor }: Edit): Promise<void> {
	const current = await getProduct(db, id, MANAGER);
	if (null === current) {
		throw new Error(`editProduct(): product ${id} not found`);
	}
	const typed = asPosted({
		name: current.name,
		category: current.category,
		variant_group: current.variantGroup,
		variant_name: current.variantName,
		description: current.description,
		website_url: current.websiteUrl,
		replacement_cost: current.replacementCost,
		rental_price: current.rentalPrice,
		active: current.isActive ? 'on' : 'off'
	});
	savedId('editProduct', await updateProduct(db, { id, ...typed, ...changes }, actor));
}

const MODE_OF_CONCEPT: Record<string, string> = {
	DEPOSIT_REFUND: 'REFUND',
	DAMAGE_CHARGE: 'CHARGE_INCIDENT'
};

async function recordInflow(db: D1Database, orderId: number, form: Fields) {
	const row = await db
		.prepare(
			'select c.full_name as name from orders o join contacts c on c.id = o.client_id where o.id = ?'
		)
		.bind(orderId)
		.first<{ name: string }>();
	const concept = String(form.concept) as CashConcept;
	const link = {
		form,
		concept,
		entityType: 'ORDER',
		entityId: orderId,
		payee: row?.name ?? 'Cliente'
	};
	return recordLinkedMovement(db, link, MANAGER);
}

async function payment({ db }: Context, orderId: number, fields: Fields = {}): Promise<number> {
	const defaults = {
		pedido: String(orderId),
		concept: 'INSTALLMENT',
		payment_method: 'CASH',
		amount: '10.000',
		movement_date: getTodaysDate()
	};
	const input: Record<string, unknown> = { ...defaults, ...fields };
	const concept = String(input.concept);
	if ('INSTALLMENT' === concept || 'SECURITY_DEPOSIT' === concept) {
		return savedId('payment', await recordInflow(db, orderId, input));
	}
	input.mode = MODE_OF_CONCEPT[concept] ?? 'OTHER';
	return savedId('payment', await recordPayment(db, input, MANAGER));
}

async function paymentAs(
	{ db }: Context,
	{ orderId, actor }: { orderId: number; actor: Actor },
	fields: Fields = {}
): Promise<SaveResult<{ id: number }>> {
	const form = {
		payment_method: 'CASH',
		amount: '10.000',
		movement_date: getTodaysDate(),
		...fields
	};
	const concept = String(fields.concept ?? 'INSTALLMENT') as CashConcept;
	const link = { form, concept, entityType: 'ORDER', entityId: orderId, payee: 'Cliente' };
	return recordLinkedMovement(db, link, actor);
}

async function receivable(
	{ db }: Context,
	orderIds: number[],
	fields: Fields = {}
): Promise<number> {
	const input = { orders: orderIds, payment_terms: 'Contado', ...fields };
	return savedId('receivable', await issueReceivable(db, input, MANAGER));
}

async function hire({ db, next }: Context, fields: Fields): Promise<number> {
	const number = next();
	const defaults = {
		full_name: `Empleado ${number}`,
		phone: `301${String(number).padStart(7, '0')}`,
		document_id: String(20_000_000 + number),
		monthly_salary: '1.750.905',
		position: 'Bodega',
		start: '2024-01-01'
	};
	return savedId('employee', await createEmployee(db, { ...defaults, ...fields }, MANAGER));
}

async function employee(context: Context, fields: EmployeeFields): Promise<Actor> {
	const { roles, username, password = TEST_PASSWORD, ...input } = fields;
	const employeeId = await hire(context, input);
	const login = {
		username: username ?? `empleado${context.next()}`,
		roles,
		employee_id: employeeId,
		password
	};
	const environment = { db: context.db, pepper: TEST_PEPPER };
	const loginId = savedId('employee', await createLogin(environment, login, ADMIN));
	const stored = await getLogin(context.db, loginId, ADMIN);
	return {
		username: stored?.username ?? login.username,
		employeeId,
		roles: stored?.roles ?? roles,
		kind: 'user'
	};
}

type CountFields = {
	quantity: number;
	status?: ProductCountStatus;
	actor?: Actor;
	reviewer?: Actor;
	note?: string;
	rejection_note?: string;
};

async function sentCount(
	{ db }: Context,
	productId: number,
	fields: CountFields
): Promise<{ id: number; details: string }> {
	const actor = fields.actor ?? WAREHOUSE;
	const stock = await db
		.prepare('select total_quantity from products where id = ?')
		.bind(productId)
		.first<{ total_quantity: number }>();
	const snapshot = {
		stock: stock?.total_quantity ?? 0,
		on_rent: 0,
		lost: 0,
		unrecoverable: 0,
		recoverable: 0
	};
	const details = countDetailsSchema.parse({
		quantity: fields.quantity,
		note: fields.note,
		counter_name: actor.username,
		snapshot
	});
	const values = { product_id: productId, status: 'PENDING', details: JSON.stringify(details) };
	const write = { table: 'product_counts', entityType: 'PRODUCT_COUNT', actor, values };
	const [inserted] = await db.batch(auditedInsert(db, write));
	return { id: inserted.meta.last_row_id, details: values.details };
}

function reviewStatements(
	{ db }: Context,
	sent: { id: number; details: string },
	review: { status: 'APPROVED' | 'REJECTED'; reviewer: Actor; details: string }
): D1PreparedStatement[] {
	const { status, reviewer, details } = review;
	return auditedUpdate(db, {
		table: 'product_counts',
		entityType: 'PRODUCT_COUNT',
		actor: reviewer,
		id: sent.id,
		action: status,
		current: { status: 'PENDING', reviewed_by: null, reviewed_at: null, details: sent.details },
		changes: { status, reviewed_by: reviewer.username, reviewed_at: nowInSeconds(), details }
	});
}

async function reviewedCount(
	context: Context,
	sent: { id: number; productId: number; details: string },
	fields: CountFields & { status: 'APPROVED' | 'REJECTED' }
): Promise<void> {
	const { status, reviewer = MANAGER } = fields;
	const reviewed = countDetailsSchema.parse({
		...JSON.parse(sent.details),
		reviewer_name: reviewer.username,
		rejection_note: fields.rejection_note
	});
	const details = JSON.stringify(reviewed);
	const statements = reviewStatements(context, sent, { status, reviewer, details });
	const { productId, quantity } = { ...sent, ...fields };
	const stock =
		'APPROVED' === status
			? await setStock(context.db, reviewer, { productId, quantity, reason: STOCK_FIXED })
			: [];
	await context.db.batch([...statements, ...stock]);
}

async function productCount(
	context: Context,
	productId: number,
	fields: CountFields
): Promise<number> {
	const sent = await sentCount(context, productId, fields);
	const { status = 'APPROVED' } = fields;
	if ('PENDING' !== status) {
		await reviewedCount(context, { ...sent, productId }, { ...fields, status });
	}
	return sent.id;
}

export function createFixture({ catalog = false }: { catalog?: boolean } = {}) {
	const { db, database } = createMemoryD1();
	database.exec(readFileSync('scripts/settings-defaults.sql', 'utf8'));
	if (catalog) {
		database.exec(readFileSync('scripts/catalog.sql', 'utf8'));
	}
	let sequence = 0;
	const context: Context = { db, next: () => (sequence += 1) };
	return {
		db,
		database,
		contact: (fields?: Fields) => contact(context, fields),
		product: (fields?: Fields) => product(context, fields),
		quote: (fields?: Fields) => quote(context, fields),
		order: (fields?: OrderFields) => order(context, fields),
		advanceTo: (id: number, target: OperationalStatus | 'CONFIRMED') =>
			advanceTo(context, id, target),
		editContact: (id: number, changes: Fields, actor: Actor = MANAGER) =>
			editContact(context, { id, changes, actor }),
		editProduct: (id: number, changes: Fields, actor: Actor = MANAGER) =>
			editProduct(context, { id, changes, actor }),
		payment: (orderId: number, fields?: Fields) => payment(context, orderId, fields),
		paymentAs: (orderId: number, actor: Actor, fields?: Fields) =>
			paymentAs(context, { orderId, actor }, fields),
		receivable: (orderIds: number[], fields?: Fields) => receivable(context, orderIds, fields),
		employee: (fields: EmployeeFields) => employee(context, fields),
		count: (productId: number, fields: CountFields) => productCount(context, productId, fields)
	};
}

export async function payPayroll(
	db: D1Database,
	form: Record<string, string>,
	actor: Actor = MANAGER
): Promise<SaveResult<{ id: number }>> {
	const saved = await saveDraft(db, form, actor);
	if (!saved.ok) {
		return saved;
	}
	const run = await db
		.prepare(
			'select id, net_pay as netPay from payroll_runs where employee_id = ? and period_start = ?'
		)
		.bind(form.employee_id, form.period_start)
		.first<{ id: number; netPay: number }>();
	return payRun(
		db,
		{
			liquidacion: String(run!.id),
			net_pay: String(run!.netPay),
			payment_method: form.payment_method,
			bank_account: form.bank_account,
			other_method: form.other_method,
			movement_date: form.payment_date
		},
		actor
	);
}
