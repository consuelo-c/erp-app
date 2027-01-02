import { timingSafeEqual } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { beforeEach, expect, onTestFinished, test, vi } from 'vitest';
import { hashPassword, PASSWORD_ITERATIONS } from '../password';
import { logIn } from '../services/auth';
import { listIncidents, saveIncident } from '../services/incidents';
import { getReceipt, listPayrollRuns, openWeek, saveDraft, type Draft } from '../services/payroll';
import { getContact } from '../services/contacts';
import { getProduct } from '../services/products';
import {
	getOrder,
	getOrderChange,
	getOrderDetail,
	getOrderRequote,
	rescheduleTrips,
	updateOrder
} from '../services/orders';
import {
	cancelQuote,
	getQuote,
	getQuoteChange,
	getQuoteDuplicate,
	getQuoteTimeline,
	listQuotes,
	updateQuote
} from '../services/quotes';
import { issueReceivable } from '../services/receivables';
import { getMovement } from '../services/cash';
import { getCashStatement, listHandovers, recordHandover } from '../services/cash-handovers';
import { getAuditLog } from '../services/reports';
import { getSystemSettings, updateSystemSettings } from '../services/settings';
import { saveEmployeePunch } from '../services/timesheets';
import {
	createFixture,
	DRIVER,
	MANAGER,
	SALES,
	TEST_PASSWORD,
	TEST_PEPPER,
	payPayroll
} from './fixture';
import { createMemoryD1 } from './memory-d1';

Object.assign(crypto.subtle, { timingSafeEqual });

let database: DatabaseSync;

const MIGRATION_FILES = readdirSync('migrations')
	.filter((file) => file.endsWith('.sql'))
	.sort();

function applyMigrations(files: string[]) {
	for (const file of files) {
		database.exec(readFileSync(`migrations/${file}`, 'utf8'));
	}
}

beforeEach(() => {
	database = new DatabaseSync(':memory:');
	applyMigrations(MIGRATION_FILES);
});

function listTables(): string[] {
	const rows = database
		.prepare(
			"select name from sqlite_master where type = 'table' and name not glob 'sqlite_*' order by name"
		)
		.all();
	return rows.map((row) => String(row.name));
}

function listColumnsOf(stored: DatabaseSync, table: string): string[] {
	const rows = stored.prepare(`select name from pragma_table_info('${table}')`).all();
	return rows.map((row) => String(row.name));
}

function listColumns(table: string): string[] {
	return listColumnsOf(database, table);
}

const AUDIT = "0, 'admin', 0, 'admin'";

function insertContact(documentId: string) {
	database.exec(
		`insert into contacts (phone, full_name, document_id, created_at, created_by, updated_at, updated_by) values ('573104428890', 'Ana Pérez', '${documentId}', ${AUDIT})`
	);
}

function insertEmployee(contactId: number | null) {
	database.exec(
		`insert into employees (contact_id, created_at, created_by, updated_at, updated_by) values (${contactId}, ${AUDIT})`
	);
}

function insertUser(username: string, employeeId: number | null) {
	database.exec(
		`insert into users (username, roles, employee_id, password_hash, password_salt, password_iterations, created_at, created_by, updated_at, updated_by) values ('${username}', '["SALES"]', ${employeeId}, 'hash', 'salt', 1, ${AUDIT})`
	);
}

test('creates exactly the tables of the phases built so far', () => {
	expect(listTables()).toEqual([
		'cash_handovers',
		'cash_movements',
		'contacts',
		'employees',
		'events',
		'incidents',
		'notes',
		'orders',
		'payroll_runs',
		'product_counts',
		'products',
		'quotes',
		'receivables',
		'sessions',
		'settings',
		'timesheets',
		'users'
	]);
});

test('users: username is unique, employee_id is unique but may be null on many rows', () => {
	insertContact('1036452118');
	insertEmployee(1);
	insertUser('admin', null);
	insertUser('gerente', null);
	insertUser('ventas', 1);
	expect(() => insertUser('admin', null)).toThrow(/UNIQUE/);
	expect(() => insertUser('bodega', 1)).toThrow(/UNIQUE/);
});

test('users has no email, id_number or attributes', () => {
	const forbidden = ['email', 'id_number', 'attributes'];
	expect(listColumns('users').filter((column) => forbidden.includes(column))).toEqual([]);
});

test('employees: contact_id is required and unique, attributes defaults to {}, no active', () => {
	insertContact('1036452118');
	insertEmployee(1);
	expect(() => insertEmployee(1)).toThrow(/UNIQUE/);
	expect(() => insertEmployee(null)).toThrow(/NOT NULL/);
	expect(database.prepare('select attributes from employees').get()?.attributes).toBe('{}');
	expect(listColumns('employees')).not.toContain('active');
});

test("employees has no name, phone or ID number: they are the contact's", () => {
	const forbidden = ['full_name', 'phone', 'id_number', 'document_id'];
	expect(listColumns('employees').filter((column) => forbidden.includes(column))).toEqual([]);
});

function insertProduct(category: string, variantGroup: string | null, variantName: string | null) {
	database
		.prepare(
			`insert into products (name, category, variant_group, variant_name, rental_price, total_quantity, created_at, created_by, updated_at, updated_by) values ('Mantel', ?, ?, ?, 8000, 10, ${AUDIT})`
		)
		.run(category, variantGroup, variantName);
}

test('notes: the database rejects a subject notas are not written on', () => {
	const insert = (entityType: string) =>
		database
			.prepare(
				`insert into notes (entity_type, entity_id, body, created_at, created_by, updated_at, updated_by)
				values (?, 1, 'Faltan copas', ${AUDIT})`
			)
			.run(entityType);
	insert('ORDER');
	expect(() => insert('RECEIVABLE')).toThrow(/CHECK/);
});

test('products: the database rejects an unknown category', () => {
	insertProduct('LINENS', null, null);
	expect(() => insertProduct('FURNITURE', null, null)).toThrow(/CHECK/);
	expect(database.prepare('select active from products').get()?.active).toBe(1);
});

test('products: a variant name repeats in its group only by case, and products without variants never collide', () => {
	insertProduct('LINENS', 'Mantel cuadrado 50×50', 'Dorado');
	insertProduct('LINENS', 'Mantel cuadrado 50×50', 'Rojo');
	insertProduct('LINENS', null, null);
	insertProduct('LINENS', null, null);
	expect(() => insertProduct('LINENS', 'mantel CUADRADO 50×50', 'DORADO')).toThrow(/UNIQUE/);
});

type OrderInsert = {
	status?: string;
	deliveryMethod?: string;
	pickupMethod?: string;
	clientId?: number;
};

let publicToken = 0;

function insertOrder({
	status = 'CONFIRMED',
	deliveryMethod = 'COMPANY_DELIVERY',
	pickupMethod = 'COMPANY_PICKUP',
	clientId = 1
}: OrderInsert) {
	publicToken += 1;
	const columns =
		'public_token, client_id, status, event_date, delivery_date, pickup_date, rental_days, client_attributes, delivery_attributes, pickup_attributes, order_items, items_total, order_total, created_at, created_by, updated_at, updated_by';
	database
		.prepare(
			`insert into orders (${columns}) values (?, ?, ?, '2026-08-15', '2026-08-14', '2026-08-16', 2, '{}', ?, ?, '[]', 0, 0, ${AUDIT})`
		)
		.run(
			String(publicToken),
			clientId,
			status,
			JSON.stringify({ method: deliveryMethod }),
			JSON.stringify({ method: pickupMethod })
		);
}

test('orders: the database rejects an unknown status, delivery method or return method', () => {
	insertContact('1036452118');
	insertOrder({});
	insertOrder({
		status: 'DELIVERED',
		deliveryMethod: 'CLIENT_PICKUP',
		pickupMethod: 'CLIENT_RETURN'
	});
	expect(() => insertOrder({ status: 'LOST' })).toThrow(/CHECK/);
	expect(() => insertOrder({ status: 'DRAFT' })).toThrow(/CHECK/);
	expect(() => insertOrder({ deliveryMethod: 'CLIENT_RETURN' })).toThrow(/CHECK/);
	expect(() => insertOrder({ pickupMethod: 'CLIENT_PICKUP' })).toThrow(/CHECK/);
	expect(() => database.exec(`update orders set delivery_attributes = '{}' where id = 1`)).toThrow(
		/CHECK/
	);
	const order = database.prepare('select has_incident, attributes from orders').get();
	expect(order).toEqual({ has_incident: 0, attributes: '{}' });
});

test('incidents: the database rejects an unknown status or responsible party', () => {
	insertContact('1036452118');
	insertOrder({});
	const insert = (party: string, status: string) =>
		database
			.prepare(
				`insert into incidents (order_id, incident_items, incident_description, responsible_party, status, created_at, created_by, updated_at, updated_by) values (1, '[]', 'x', ?, ?, ${AUDIT})`
			)
			.run(party, status);
	expect(() => insert('NEIGHBOR', 'ACTIVE')).toThrow(/CHECK constraint failed/);
	expect(() => insert('UNDETERMINED', 'CLOSED')).toThrow(/CHECK constraint failed/);
});

test('inventory_counts is gone: the old counts are dropped, not migrated', () => {
	expect(listTables()).not.toContain('inventory_counts');
});

function insertCount(status: string, productId = 1) {
	return database
		.prepare(
			`insert into product_counts (product_id, status, details, created_at, created_by, updated_at, updated_by) values (?, ?, '{}', ${AUDIT})`
		)
		.run(productId, status);
}

test('product_counts: the database rejects an unknown status and an unknown product', () => {
	insertProduct('LINENS', null, null);
	expect(() => insertCount('WITHDRAWN')).toThrow(/CHECK constraint failed/);
	expect(() => insertCount('PENDING_APPROVAL')).toThrow(/CHECK constraint failed/);
	expect(() => insertCount('PENDING', 99)).toThrow(/FOREIGN KEY/);
	for (const status of ['PENDING', 'APPROVED', 'REJECTED']) {
		expect(() => insertCount(status, 1)).not.toThrow();
	}
});

test('product_counts: one pending count per product, any number of approved or rejected ones', () => {
	insertProduct('LINENS', null, null);
	insertProduct('LINENS', 'Mantel cuadrado', 'Dorado');
	insertCount('PENDING', 1);
	expect(() => insertCount('PENDING', 1)).toThrow(/UNIQUE/);
	expect(() => insertCount('PENDING', 2)).not.toThrow();
	expect(() => insertCount('APPROVED', 1)).not.toThrow();
	expect(() => insertCount('APPROVED', 1)).not.toThrow();
	expect(() => insertCount('REJECTED', 1)).not.toThrow();
});

test('product_counts are indexed by product and creation time', () => {
	const indexes = database.prepare("select name from pragma_index_list('product_counts')").all();
	expect(indexes.map((index) => index.name)).toContain('product_counts_product_id_created_at');
});

test('orders: public_token is unique and client_id must be a contact', () => {
	insertContact('1036452118');
	insertOrder({});
	publicToken -= 1;
	expect(() => insertOrder({})).toThrow(/UNIQUE/);
	expect(() => insertOrder({ clientId: 99 })).toThrow(/FOREIGN KEY/);
});

test('orders are indexed by its three dates, status and client_id', () => {
	const indexedColumns = database
		.prepare(
			"select info.name from pragma_index_list('orders') as list, pragma_index_info(list.name) as info"
		)
		.all()
		.map((row) => row.name);
	expect(indexedColumns).toEqual(
		expect.arrayContaining(['delivery_date', 'pickup_date', 'event_date', 'status', 'client_id'])
	);
	expect(indexedColumns).not.toContain('order_items');
});

let quoteToken = 0;

const QUOTE_ATTRIBUTES = '{"transported_by":"COMPANY","valid_until":"2026-12-01"}';

function insertQuote(transportCost: number | null, orderId: number | null = null) {
	quoteToken += 1;
	const columns =
		'public_token, client_id, order_id, rental_days, client_attributes, quote_items, items_total, transport_cost, quote_total, attributes, created_at, created_by, updated_at, updated_by';
	return database
		.prepare(
			`insert into quotes (${columns}) values (?, 1, ?, 1, '{}', '[]', 0, ?, 0, '${QUOTE_ATTRIBUTES}', ${AUDIT})`
		)
		.run(String(quoteToken), orderId, transportCost);
}

test('quotes: numbered from 1, transport NULL is «por acordar» and 0 stays 0', () => {
	insertContact('8909039395');
	expect(insertQuote(null).lastInsertRowid).toBe(1);
	insertQuote(0);
	const rows = database.prepare('select transport_cost, attributes from quotes').all();
	expect(rows).toEqual([
		{ transport_cost: null, attributes: QUOTE_ATTRIBUTES },
		{ transport_cost: 0, attributes: QUOTE_ATTRIBUTES }
	]);
});

test('quotes: order_id is optional, a real order, and comes from one quote at most', () => {
	insertContact('8909039395');
	insertOrder({});
	insertQuote(null, 1);
	expect(() => insertQuote(null, 1)).toThrow(/UNIQUE/);
	expect(() => insertQuote(null, 99)).toThrow(/FOREIGN KEY/);
	expect(() =>
		database.exec(
			`insert into quotes (public_token, client_id, rental_days, client_attributes, quote_items, items_total, quote_total, created_at, created_by, updated_at, updated_by) values ('t', 99, 1, '{}', '[]', 0, 0, ${AUDIT})`
		)
	).toThrow(/FOREIGN KEY/);
});

test('quotes: public_token is required and unique', () => {
	insertContact('8909039395');
	insertQuote(null);
	quoteToken -= 1;
	expect(() => insertQuote(null)).toThrow(/UNIQUE/);
	expect(() =>
		database.exec(
			`insert into quotes (client_id, rental_days, client_attributes, quote_items, items_total, quote_total, created_at, created_by, updated_at, updated_by) values (1, 1, '{}', '[]', 0, 0, ${AUDIT})`
		)
	).toThrow(/NOT NULL/);
});

test("quotes has no status, incident, deposit or trip: it isn't an order", () => {
	const columns = listColumns('quotes');
	const forbidden = ['status', 'has_incident', 'deposit_amount'];
	expect(columns.filter((column) => forbidden.includes(column))).toEqual([]);
	expect(columns.filter((column) => /delivery|pickup/.test(column))).toEqual([]);
	expect(columns).toEqual(
		expect.arrayContaining(['client_id', 'order_id', 'event_date', 'quote_items'])
	);
	expect(columns).not.toEqual(
		expect.arrayContaining(['valid_until', 'transported_by', 'cancelled_at'])
	);
	expect(
		columns.filter((column) => ['valid_until', 'transported_by', 'cancelled_at'].includes(column))
	).toEqual([]);
});

test('quotes are indexed by client_id and the unique order_id, with no CHECK of their own', () => {
	const indexedColumns = database
		.prepare(
			"select info.name from pragma_index_list('quotes') as list, pragma_index_info(list.name) as info"
		)
		.all()
		.map((row) => row.name);
	expect(indexedColumns).toEqual(expect.arrayContaining(['client_id', 'order_id']));
	expect(indexedColumns).not.toContain('valid_until');
	const definition = database.prepare("select sql from sqlite_master where name = 'quotes'").get();
	expect(String(definition?.sql)).not.toMatch(/CHECK/);
});

type MovementInsert = {
	concept: string;
	amount: number;
	entityType?: string | null;
	reversesId?: number | null;
};

let receiptNumber = 0;

function insertMovement({ concept, amount, entityType = null, reversesId = null }: MovementInsert) {
	receiptNumber += 1;
	const columns =
		'concept, payment_method, amount, movement_date, entity_type, entity_id, receipt_number, reverses_id, created_at, created_by, updated_at, updated_by';
	database
		.prepare(
			`insert into cash_movements (${columns}) values (?, 'CASH', ?, '2026-10-17', ?, ?, ?, ?, ${AUDIT})`
		)
		.run(concept, amount, entityType, null === entityType ? null : 1, receiptNumber, reversesId);
}

test('cash_movements has no link columns: it links by entity_type + entity_id', () => {
	expect(listColumns('cash_movements')).not.toContain('order_id');
	expect(listColumns('cash_movements')).not.toContain('payroll_run_id');
	expect(listColumns('cash_movements')).toEqual(
		expect.arrayContaining(['entity_type', 'entity_id'])
	);
});

test("cash_movements: each concept takes its entity_type and its amount's natural sign", () => {
	insertMovement({ concept: 'PAYROLL', amount: -100, entityType: 'PAYROLL_RUN' });
	insertMovement({ concept: 'INSTALLMENT', amount: 100, entityType: 'ORDER' });
	insertMovement({ concept: 'OTHER_EXPENSE', amount: -100 });
	insertMovement({ concept: 'OTHER_INCOME', amount: 100 });
	expect(database.prepare('select attributes from cash_movements').get()?.attributes).toBe('{}');
	const refused = [
		{ concept: 'OTHER_EXPENSE', amount: 0 },
		{ concept: 'OTHER_INCOME', amount: -100 },
		{ concept: 'OTHER_INCOME', amount: 100, entityType: 'ORDER' },
		{ concept: 'OTHER_EXPENSE', amount: -100, entityType: 'ORDER' },
		{ concept: 'PAYROLL', amount: 100, entityType: 'PAYROLL_RUN' },
		{ concept: 'PAYROLL', amount: -100 },
		{ concept: 'PAYROLL', amount: -100, entityType: 'ORDER' },
		{ concept: 'INSTALLMENT', amount: 100 },
		{ concept: 'INSTALLMENT_REFUND', amount: 100, entityType: 'ORDER' },
		{ concept: 'BOGUS', amount: -100 }
	];
	for (const movement of refused) {
		expect(() => insertMovement(movement)).toThrow(/CHECK/);
	}
	expect(() =>
		database.exec(
			`insert into cash_movements (concept, payment_method, amount, movement_date, entity_type, receipt_number, created_at, created_by, updated_at, updated_by) values ('PAYROLL', 'CASH', -100, '2026-10-17', 'PAYROLL_RUN', 99, ${AUDIT})`
		)
	).toThrow(/CHECK/);
});

test('an offsetting movement flips the sign: it points at the original with reverses_id', () => {
	insertMovement({ concept: 'PAYROLL', amount: -100, entityType: 'PAYROLL_RUN' });
	insertMovement({ concept: 'OTHER_INCOME', amount: 100 });
	insertMovement({ concept: 'PAYROLL', amount: 100, entityType: 'PAYROLL_RUN', reversesId: 1 });
	insertMovement({ concept: 'OTHER_INCOME', amount: -100, reversesId: 2 });
	expect(() =>
		insertMovement({ concept: 'PAYROLL', amount: 100, entityType: 'PAYROLL_RUN', reversesId: 1 })
	).toThrow(/UNIQUE/);
	expect(() => insertMovement({ concept: 'OTHER_INCOME', amount: -100, reversesId: 99 })).toThrow(
		/FOREIGN KEY/
	);
});

test('receipt_number is required and unique per sign', () => {
	const insert = (amount: number, number: number | null) =>
		database.exec(
			`insert into cash_movements (concept, payment_method, amount, movement_date, receipt_number, created_at, created_by, updated_at, updated_by) values ('${0 < amount ? 'OTHER_INCOME' : 'OTHER_EXPENSE'}', 'CASH', ${amount}, '2026-10-17', ${number}, ${AUDIT})`
		);
	insert(-100, 1);
	insert(100, 1);
	expect(() => insert(-50, 1)).toThrow(/UNIQUE/);
	expect(() => insert(-50, null)).toThrow(/NOT NULL/);
});

test('cash_movements: an INSTALLMENT links to an order only, a cuenta de cobro takes none', () => {
	insertMovement({ concept: 'INSTALLMENT', amount: 100, entityType: 'ORDER' });
	insertMovement({ concept: 'INSTALLMENT', amount: -100, entityType: 'ORDER', reversesId: 1 });
	const refused = [
		{ concept: 'INSTALLMENT', amount: 100, entityType: 'RECEIVABLE' },
		{ concept: 'SECURITY_DEPOSIT', amount: 100, entityType: 'RECEIVABLE' },
		{ concept: 'INSTALLMENT_REFUND', amount: -100, entityType: 'RECEIVABLE' },
		{ concept: 'CARRIER_PAYMENT', amount: -100, entityType: 'RECEIVABLE' },
		{ concept: 'INSTALLMENT', amount: -100, entityType: 'ORDER' },
		{ concept: 'INSTALLMENT', amount: 100 },
		{ concept: 'INSTALLMENT', amount: 100, entityType: 'PAYROLL_RUN' }
	];
	for (const movement of refused) {
		expect(() => insertMovement(movement)).toThrow(/CHECK/);
	}
});

test('cash_movements: a CANCELLATION_FEE is money in on an order, offset with reverses_id', () => {
	insertMovement({ concept: 'CANCELLATION_FEE', amount: 100, entityType: 'ORDER' });
	insertMovement({ concept: 'CANCELLATION_FEE', amount: -100, entityType: 'ORDER', reversesId: 1 });
	const refused = [
		{ concept: 'CANCELLATION_FEE', amount: -100, entityType: 'ORDER' },
		{ concept: 'CANCELLATION_FEE', amount: 100, entityType: 'RECEIVABLE' },
		{ concept: 'CANCELLATION_FEE', amount: 100 }
	];
	for (const movement of refused) {
		expect(() => insertMovement(movement)).toThrow(/CHECK/);
	}
});

function insertReceivable(clientId: number) {
	return database
		.prepare(
			`insert into receivables (client_id, issue_date, created_at, created_by, updated_at, updated_by) values (?, '2026-11-04', ${AUDIT})`
		)
		.run(clientId);
}

function indexedColumnsOf(table: string): unknown[] {
	return database
		.prepare(
			`select info.name from pragma_index_list('${table}') as list, pragma_index_info(list.name) as info`
		)
		.all()
		.map((row) => row.name);
}

test('receivables: client_id must be a contact, attributes defaults to {}, indexed by client_id', () => {
	insertContact('8909039395');
	insertReceivable(1);
	expect(() => insertReceivable(99)).toThrow(/FOREIGN KEY/);
	expect(database.prepare('select attributes from receivables').get()?.attributes).toBe('{}');
	expect(listColumns('receivables')).toEqual([
		'id',
		'client_id',
		'issue_date',
		'attributes',
		'created_at',
		'created_by',
		'updated_at',
		'updated_by',
		'public_token'
	]);
	expect(indexedColumnsOf('receivables')).toContain('client_id');
});

test('orders: receivable_id is NULL until billed, a real cuenta de cobro, and indexed', () => {
	insertContact('8909039395');
	insertOrder({});
	insertReceivable(1);
	expect(database.prepare('select receivable_id from orders').get()?.receivable_id).toBeNull();
	database.exec('update orders set receivable_id = 1 where id = 1');
	expect(() => database.exec('update orders set receivable_id = 99 where id = 1')).toThrow(
		/FOREIGN KEY/
	);
	expect(indexedColumnsOf('orders')).toContain('receivable_id');
});

test('users, employees, sessions, products, orders, quotes and receivables carry the audit columns', () => {
	const audit = ['created_at', 'created_by', 'updated_at', 'updated_by'];
	const tables = ['users', 'employees', 'sessions', 'products', 'orders', 'quotes', 'receivables'];
	for (const table of tables) {
		expect(listColumns(table)).toEqual(expect.arrayContaining(audit));
	}
});

test('sessions are indexed by user_id', () => {
	const indexedColumns = database
		.prepare(
			"select info.name from pragma_index_list('sessions') as list, pragma_index_info(list.name) as info"
		)
		.all()
		.map((row) => row.name);
	expect(indexedColumns).toContain('user_id');
});

test('no column is REAL', () => {
	const realColumns = listTables().flatMap((table) =>
		database.prepare(`select name from pragma_table_info('${table}') where type = 'REAL'`).all()
	);
	expect(realColumns).toEqual([]);
});

test('events rejects UPDATE and DELETE', () => {
	database.exec(
		"insert into events (entity_type, action, actor_username, actor_kind, created_at) values ('SETTINGS', 'EDITED', 'admin', 'user', 0)"
	);
	expect(() => database.exec("update events set reason = 'x'")).toThrow(/append-only/);
	expect(() => database.exec('delete from events')).toThrow(/append-only/);
});

test('events: an event never carries both an id and a key', () => {
	expect(() =>
		database.exec(
			"insert into events (entity_type, entity_id, entity_key, action, actor_username, actor_kind, created_at) values ('SETTINGS', 1, 'COMPANY_NAME', 'EDITED', 'admin', 'user', 0)"
		)
	).toThrow(/CHECK constraint failed/);
});

test('contacts: document_id is required and unique', () => {
	insertContact('1036452118');
	expect(() => insertContact('1036452118')).toThrow(/UNIQUE/);
	expect(() =>
		database.exec(
			`insert into contacts (phone, full_name, created_at, created_by, updated_at, updated_by) values ('13055550142', 'Tourist', ${AUDIT})`
		)
	).toThrow(/NOT NULL/);
});

test('events rejects an unknown actor_kind', () => {
	expect(() =>
		database.exec(
			"insert into events (entity_type, action, actor_username, actor_kind, created_at) values ('SETTINGS', 'EDITED', 'admin', 'robot', 0)"
		)
	).toThrow(/CHECK/);
});

function readSchema(): string[] {
	return database
		.prepare(
			"select type, name, tbl_name, sql from sqlite_master where name not glob 'sqlite_*' order by name"
		)
		.all()
		.map((row) => `${row.type} ${row.name} ${row.tbl_name} ${row.sql}`);
}

test("the new cash concepts' migration keeps every row, the receipt index and the self reference", () => {
	const index = MIGRATION_FILES.findIndex((file) => file.startsWith('0004_'));
	database = new DatabaseSync(':memory:');
	applyMigrations(MIGRATION_FILES.slice(0, index));
	insertMovement({ concept: 'OTHER_EXPENSE', amount: -100 });
	insertMovement({ concept: 'INSTALLMENT', amount: 100, entityType: 'ORDER' });
	insertMovement({ concept: 'OTHER_EXPENSE', amount: 100, reversesId: 1 });
	const rows = database.prepare('select * from cash_movements order by id').all();
	const before = readSchema();
	database.exec('PRAGMA foreign_keys = ON');
	database.exec('begin');
	applyMigrations(MIGRATION_FILES.slice(index, index + 1));
	database.exec('commit');
	expect(database.prepare('select * from cash_movements order by id').all()).toEqual(rows);
	const changed = readSchema().filter((entry) => !before.includes(entry));
	expect(changed).toHaveLength(1);
	expect(changed[0]).toMatch(/^table cash_movements cash_movements CREATE TABLE `cash_movements`/);
	expect(changed[0]).not.toContain('__old_');
	expect(changed[0]).toContain("'DAMAGE_CHARGE'");
	const { receipt_number } = database
		.prepare('select receipt_number from cash_movements where id = 1')
		.get()!;
	expect(() =>
		database.exec(
			`insert into cash_movements (concept, payment_method, amount, movement_date, receipt_number, created_at, created_by, updated_at, updated_by) values ('OTHER_EXPENSE', 'CASH', -50, '2026-10-17', ${receipt_number}, ${AUDIT})`
		)
	).toThrow(/UNIQUE/);
	expect(() => insertMovement({ concept: 'OTHER_INCOME', amount: -100, reversesId: 99 })).toThrow(
		/FOREIGN KEY/
	);
});

test("the order-only INSTALLMENT's migration keeps every row, the indexes, the self reference and events' triggers", () => {
	const index = MIGRATION_FILES.findIndex((file) => file.startsWith('0005_'));
	database = new DatabaseSync(':memory:');
	applyMigrations(MIGRATION_FILES.slice(0, index));
	insertMovement({ concept: 'INSTALLMENT', amount: 100, entityType: 'ORDER' });
	insertMovement({ concept: 'INSTALLMENT', amount: -100, entityType: 'ORDER', reversesId: 1 });
	insertMovement({ concept: 'OTHER_EXPENSE', amount: -100 });
	database.exec(
		"insert into events (entity_type, action, actor_username, actor_kind, created_at) values ('SETTINGS', 'EDITED', 'admin', 'user', 0)"
	);
	const rows = database.prepare('select * from cash_movements order by id').all();
	const before = readSchema();
	database.exec('PRAGMA foreign_keys = ON');
	database.exec('begin');
	applyMigrations(MIGRATION_FILES.slice(index, index + 1));
	database.exec('commit');
	expect(database.prepare('select * from cash_movements order by id').all()).toEqual(rows);
	const changed = readSchema().filter((entry) => !before.includes(entry));
	expect(changed).toHaveLength(1);
	expect(changed[0]).toMatch(/^table cash_movements cash_movements CREATE TABLE `cash_movements`/);
	expect(changed[0]).not.toContain("'RECEIVABLE'");
	expect(() =>
		insertMovement({ concept: 'INSTALLMENT', amount: 100, entityType: 'RECEIVABLE' })
	).toThrow(/CHECK/);
	expect(() => insertMovement({ concept: 'OTHER_INCOME', amount: -100, reversesId: 99 })).toThrow(
		/FOREIGN KEY/
	);
	expect(() => database.exec("update events set reason = 'x'")).toThrow(/append-only/);
	expect(() => database.exec('delete from events')).toThrow(/append-only/);
});

test('cash_movements: the three new expense concepts go out on no link, like OTHER_EXPENSE', () => {
	for (const concept of ['TRANSPORT_EXPENSE', 'SUPPLIES_EXPENSE', 'RENT']) {
		insertMovement({ concept, amount: -100 });
		expect(() => insertMovement({ concept, amount: 100 })).toThrow(/CHECK/);
		expect(() => insertMovement({ concept, amount: -100, entityType: 'ORDER' })).toThrow(/CHECK/);
	}
});

test('a successful login re-hashes a password stored with a lower iteration count', async () => {
	const fixture = createFixture();
	await fixture.employee({ roles: ['MANAGER'], username: 'gerente' });
	const older = await hashPassword(TEST_PASSWORD, TEST_PEPPER, 1000);
	fixture.database
		.prepare(
			"update users set password_hash = ?, password_salt = ?, password_iterations = ? where username = 'gerente'"
		)
		.run(older.hash, older.salt, older.iterations);
	const attempt = () =>
		logIn(
			fixture.db,
			{ username: 'gerente', password: TEST_PASSWORD },
			{
				secrets: { pepper: TEST_PEPPER, adminPassword: 'clave-admin' },
				request: { ip: '203.0.113.7', userAgent: 'Prueba/1.0' }
			}
		);
	expect(await attempt()).not.toBeNull();
	const row = fixture.database
		.prepare("select password_iterations from users where username = 'gerente'")
		.get();
	expect(row?.password_iterations).toBe(PASSWORD_ITERATIONS);
	expect(await attempt()).not.toBeNull();
});

test('General loads and saves with the retired ORDERS_SUGGESTED_ADVANCE_PCT row still stored', async () => {
	const { db, database: stored } = createFixture();
	stored.exec(
		"insert into settings (key, value, created_at, created_by, updated_at, updated_by) values ('ORDERS_SUGGESTED_ADVANCE_PCT', '50', 0, 'system', 0, 'system')"
	);
	const readValue = (key: string) =>
		stored.prepare('select value, updated_by from settings where key = ?').get(key);
	const modules = ['COMPANY', 'QUOTES'] as const;
	const values = await getSystemSettings(db, [...modules], MANAGER);
	expect(values).not.toHaveProperty('ORDERS_SUGGESTED_ADVANCE_PCT');
	const form = { ...values, COMPANY_NAME: 'Banquetes C' };
	expect(await updateSystemSettings(db, { modules: [...modules], values: form }, MANAGER)).toEqual({
		ok: true
	});
	expect(readValue('COMPANY_NAME')).toMatchObject({ value: 'Banquetes C' });
	expect(readValue('ORDERS_SUGGESTED_ADVANCE_PCT')).toEqual({ value: '50', updated_by: 'system' });
});

test('a quote saved before «Quién transporta» existed reads as the company', async () => {
	const fixture = createFixture();
	const clientId = await fixture.contact({
		full_name: 'Luz Marina Restrepo',
		phone: '573104428890'
	});
	const productId = await fixture.product({ name: 'Silla Tiffany dorada' });
	fixture.database.exec(
		`insert into quotes (public_token, client_id, rental_days, client_attributes,
		quote_items, items_total, quote_total, attributes, created_at, created_by, updated_at, updated_by)
		values ('legacyquote01', ${clientId}, 1,
		'{"name":"Luz Marina Restrepo","phone":"573104428890","whatsapp":null}',
		'[{"product_id":${productId},"name":"Silla Tiffany dorada","qty":10,"list_price":2500,"unit_price":2500,"line_total":25000}]',
		25000, 25000, '{"transported_by":"COMPANY","valid_until":"2026-12-01"}', 0, 'admin', 0, 'admin')`
	);
	const { id } = fixture.database
		.prepare("select id from quotes where public_token = 'legacyquote01'")
		.get() as { id: number };
	expect((await getQuote(fixture.db, id, SALES))?.transportedBy).toBe('COMPANY');
});

test('a quote saved before the event date was required lists only with both dates cleared', async () => {
	const fixture = createFixture();
	const clientId = await fixture.contact({ full_name: 'Luz Marina Restrepo' });
	fixture.database.exec(
		`insert into quotes (public_token, client_id, rental_days, client_attributes,
		quote_items, items_total, quote_total, attributes, created_at, created_by, updated_at, updated_by)
		values ('legacyquote02', ${clientId}, 1,
		'{"name":"Luz Marina Restrepo","phone":"573104428890","whatsapp":null}', '[]', 0, 0,
		'{"transported_by":"COMPANY","valid_until":"2026-12-01"}', 0, 'admin', 0, 'admin')`
	);
	const listed = async (input: object) =>
		(await listQuotes(fixture.db, input, SALES)).quotes.map(({ eventDate }) => eventDate);
	expect(await listed({})).toEqual([]);
	expect(await listed({ from: '', to: '2099-12-31' })).toEqual([]);
	expect(await listed({ from: '2000-01-01', to: '' })).toEqual([]);
	expect(await listed({ from: '', to: '' })).toEqual([null]);
});

test('an entrega that carried deposits, before one envelope per person, gives its amount plus its deposits', async () => {
	const fixture = createFixture();
	const { db } = fixture;
	const driver = await fixture.employee({ roles: ['DRIVER'], full_name: 'Carlos Ospina' });
	const seller = await fixture.employee({ roles: ['SALES'], full_name: 'Ana Restrepo' });
	const line = { product_id: await fixture.product(), qty: 1, unit_price: 5_000_000 };
	const orderId = await fixture.order({
		status: 'OUT_FOR_DELIVERY',
		deposit_amount: 300000,
		order_items: [line]
	});
	const collected = {
		payment_method: 'CASH',
		movement_date: '2026-11-20'
	};
	for (const [concept, amount] of [
		['INSTALLMENT', '680.000'],
		['SECURITY_DEPOSIT', '300.000']
	]) {
		expect(
			await fixture.paymentAs(orderId, driver, { ...collected, concept, amount })
		).toMatchObject({
			ok: true
		});
	}
	const handover = {
		employee_id: String(driver.employeeId),
		amount: '380.000',
		handover_date: '2026-11-20'
	};
	expect(await recordHandover(db, handover, seller)).toMatchObject({ ok: true });
	fixture.database.prepare('update cash_handovers set attributes = ?').run(
		JSON.stringify({
			receiver_employee_id: seller.employeeId,
			deposits: [{ order_id: orderId, amount: 300000 }]
		})
	);
	expect((await getCashStatement(db, { employee_id: driver.employeeId }, MANAGER))?.closing).toBe(
		300000
	);
	const sellers = await getCashStatement(db, { employee_id: seller.employeeId }, MANAGER);
	expect(sellers?.closing).toBe(680000);
	expect(sellers?.lines.find(({ kind }) => 'HANDOVERS_RECEIVED' === kind)?.total).toBe(680000);
	const list = await listHandovers(db, { from: '2026-11-20', to: '2026-11-20' }, MANAGER);
	expect(list.handovers).toMatchObject([
		{ amount: 380000, depositsAmount: 300000, orderIds: [orderId] }
	]);
});

test('an old entrega with no receiver keeps its deposits and a cuadre from before the difference reads none', async () => {
	const fixture = createFixture();
	const { db } = fixture;
	const driver = await fixture.employee({ roles: ['DRIVER'] });
	const old = `{"deposits":[{"order_id":41,"amount":50000}]}`;
	fixture.database
		.prepare(
			`insert into cash_handovers (employee_id, amount, handover_date, note, attributes, created_by, created_at, updated_by, updated_at)
			values (?, 20000, '2026-12-05', 'Antigua', ?, 'system', 0, 'system', 0)`
		)
		.run(driver.employeeId!, old);
	fixture.database
		.prepare(
			`insert into cash_handovers (employee_id, amount, handover_date, attributes, created_by, created_at, updated_by, updated_at)
			values (?, 580000, '2026-12-06', '{"kind":"COUNT"}', 'system', 0, 'system', 0)`
		)
		.run(driver.employeeId!);
	const { handovers } = await listHandovers(db, { from: '2026-12-01', to: '2026-12-13' }, MANAGER);
	expect(handovers.find((row) => !row.isCount)).toMatchObject({
		receiver: null,
		amount: 20_000,
		depositsAmount: 50_000,
		orderIds: [41]
	});
	expect(handovers.find((row) => row.isCount)?.difference).toBeNull();
});

function seedPesoDiscounts(stored: DatabaseSync) {
	stored.exec(
		`insert into contacts (phone, full_name, document_id, created_at, created_by, updated_at, updated_by) values ('573104428890', 'Luz Marina Restrepo', '1036452118', ${AUDIT})`
	);
	const client = '{"name":"Luz Marina Restrepo","phone":"573104428890","whatsapp":null}';
	const lines =
		'[{"product_id":1,"name":"Silla Tiffany dorada","qty":172,"list_price":2500,"unit_price":2500,"line_total":430000}]';
	const trip = (method: string) =>
		JSON.stringify({
			method,
			time: '08:00',
			address_1: 'Calle 10',
			address_2: null,
			carrier: null,
			notes: null
		});
	const insertOrder = stored.prepare(
		`insert into orders (public_token, client_id, status, event_date, delivery_date, pickup_date, rental_days, client_attributes, delivery_attributes, pickup_attributes, order_items, items_total, discount, order_total, attributes, created_at, created_by, updated_at, updated_by) values (?, 1, 'CONFIRMED', '2026-08-15', '2026-08-14', '2026-08-16', 1, ?, ?, ?, ?, 430000, ?, ?, ?, ${AUDIT})`
	);
	insertOrder.run(
		'legacyorder01',
		client,
		trip('COMPANY_DELIVERY'),
		trip('COMPANY_PICKUP'),
		lines,
		50000,
		380000,
		'{"notes":"Portería 3"}'
	);
	insertOrder.run(
		'legacyorder02',
		client,
		trip('COMPANY_DELIVERY'),
		trip('COMPANY_PICKUP'),
		lines,
		0,
		430000,
		'{}'
	);
	stored.exec(
		`insert into quotes (public_token, client_id, valid_until, rental_days, client_attributes, quote_items, items_total, discount, quote_total, created_at, created_by, updated_at, updated_by) values ('legacyquote01', 1, '2026-12-01', 1, '${client}', '${lines}', 430000, 50000, 380000, ${AUDIT})`
	);
}

test("the discount's migration moves each peso discount into attributes, read back as a legacy one", async () => {
	const discountMigration = MIGRATION_FILES.find((file) => file.startsWith('0006_'))!;
	const { db, database: stored } = createMemoryD1({ before: '0006_' });
	seedPesoDiscounts(stored);
	stored.exec(readFileSync(`migrations/${discountMigration}`, 'utf8'));
	expect(listColumnsOf(stored, 'orders')).not.toContain('discount');
	expect(listColumnsOf(stored, 'quotes')).not.toContain('discount');
	const attributes = stored.prepare('select attributes from orders order by id').all();
	expect(attributes).toEqual([
		{ attributes: '{"notes":"Portería 3","discount":50000}' },
		{ attributes: '{}' }
	]);
	for (const file of MIGRATION_FILES.filter((each) => each > discountMigration)) {
		stored.exec(readFileSync(`migrations/${file}`, 'utf8'));
	}
	const legacy = { discount: 50000, discountPercent: null };
	expect(await getOrder(db, 1, SALES)).toMatchObject({ ...legacy, orderTotal: 380000 });
	expect((await getOrderDetail(db, 1, SALES))?.notes[0].text).toBe('Portería 3');
	expect(await getOrder(db, 2, SALES)).toMatchObject({ discount: 0, discountPercent: null });
	expect(await getQuote(db, 1, SALES)).toMatchObject({ ...legacy, quoteTotal: 380000 });
	const form = {
		id: 1,
		client_id: 1,
		client_name: 'Luz Marina Restrepo',
		event_date: '2026-12-12',
		valid_until: '2026-12-01',
		rental_days: 1,
		quote_items: [{ product_id: 1, qty: 172, unit_price: 2500 }],
		discount_percent: 12,
		transported_by: 'COMPANY'
	};
	expect(await updateQuote(db, form, SALES)).toEqual({ ok: true, id: 1 });
	const saved = { discount: 51600, discountPercent: 12, quoteTotal: 378400 };
	expect(await getQuote(db, 1, SALES)).toMatchObject(saved);
});

function migratedPesoDiscounts(): D1Database {
	const { db, database: stored } = createMemoryD1({ before: '0006_' });
	seedPesoDiscounts(stored);
	for (const file of MIGRATION_FILES.filter((each) => each >= '0006_')) {
		stored.exec(readFileSync(`migrations/${file}`, 'utf8'));
	}
	stored.exec(readFileSync('scripts/settings-defaults.sql', 'utf8'));
	stored.exec(
		`insert into products (name, category, rental_price, total_quantity, created_at, created_by, updated_at, updated_by) values ('Silla Tiffany dorada', 'CHAIRS_TABLES', 2500, 500, ${AUDIT})`
	);
	return db;
}

function editedEventId(db: D1Database, entityType: 'ORDER' | 'QUOTE'): Promise<number> {
	return db
		.prepare("select id from events where entity_type = ? and action = 'EDITED'")
		.bind(entityType)
		.first<{ id: number }>()
		.then((row) => row!.id);
}

test('«Cotizar de nuevo» and «Duplicar» from a peso discount carry its pesos as they were', async () => {
	const db = migratedPesoDiscounts();
	const legacy = [50000, null];
	const requote = await getOrderRequote(db, 1, SALES);
	expect([requote?.draft.discount, requote?.draft.discountPercent]).toEqual(legacy);
	const duplicate = await getQuoteDuplicate(db, 1, SALES);
	expect([duplicate?.draft.discount, duplicate?.draft.discountPercent]).toEqual(legacy);
});

test("a peso discount's first percentage reads from its pesos, on an order and a quote", async () => {
	const db = migratedPesoDiscounts();
	const trip = (method: string) => ({ method, time: '08:00', address_1: 'Calle 10' });
	const order = {
		id: 1,
		client_id: 1,
		client_name: 'Luz Marina Restrepo',
		client_phone: '310 442 8890',
		event_date: '2026-08-15',
		delivery_date: '2026-08-14',
		pickup_date: '2026-08-16',
		rental_days: 1,
		delivery_attributes: trip('COMPANY_DELIVERY'),
		pickup_attributes: trip('COMPANY_PICKUP'),
		order_items: [{ product_id: 1, qty: 172, unit_price: 2500 }],
		discount_percent: 12,
		transport_cost: 0,
		deposit_amount: 0,
		notes: 'Portería 3'
	};
	expect(await updateOrder(db, order, MANAGER)).toMatchObject({ ok: true });
	const orderEdit = { order: 1, event: await editedEventId(db, 'ORDER') };
	const percentFromPesos = [{ label: 'Descuento', change: '$50.000 → 12 %' }];
	expect(await getOrderChange(db, orderEdit, SALES)).toEqual(percentFromPesos);
	const quote = {
		id: 1,
		client_id: 1,
		client_name: 'Luz Marina Restrepo',
		event_date: '2026-12-12',
		valid_until: '2026-12-01',
		rental_days: 1,
		quote_items: [{ product_id: 1, qty: 172, unit_price: 2500 }],
		discount_percent: 12,
		transported_by: 'COMPANY'
	};
	expect(await updateQuote(db, quote, SALES)).toEqual({ ok: true, id: 1 });
	const quoteEdit = { quote: 1, event: await editedEventId(db, 'QUOTE') };
	const datedNow = { label: 'Fecha del evento', change: 'Sin fecha → 12 dic 2026' };
	expect(await getQuoteChange(db, quoteEdit, SALES)).toEqual([datedNow, ...percentFromPesos]);
});

test('a frozen order with a peso discount keeps its discount and total when it saves, read back through the service', async () => {
	const db = migratedPesoDiscounts();
	vi.useFakeTimers({ toFake: ['Date'] });
	onTestFinished(() => {
		vi.useRealTimers();
	});
	vi.setSystemTime(new Date('2026-08-20T15:00:00Z'));
	expect(await issueReceivable(db, { orders: [1], payment_terms: 'Contado' }, SALES)).toMatchObject(
		{
			ok: true
		}
	);
	vi.setSystemTime(new Date('2026-09-11T05:00:00Z'));
	const trip = (method: string) => ({ method, time: '08:00', address_1: 'Calle 10' });
	const order = {
		id: 1,
		client_id: 1,
		client_name: 'Luz Marina Restrepo',
		client_phone: '310 442 8890',
		event_date: '2026-08-15',
		delivery_date: '2026-08-14',
		pickup_date: '2026-08-16',
		rental_days: 1,
		delivery_attributes: trip('COMPANY_DELIVERY'),
		pickup_attributes: trip('COMPANY_PICKUP'),
		order_items: [{ product_id: 1, qty: 172, unit_price: 2500 }],
		discount_percent: 12,
		transport_cost: 0,
		deposit_amount: 0,
		observations: 'Portería 3'
	};
	expect(await updateOrder(db, { ...order, discount_percent: 20 }, MANAGER)).toMatchObject({
		ok: false,
		errors: { discount_percent: 'La cuenta de cobro Nº 1 ya está en contabilidad' }
	});
	expect(await updateOrder(db, order, MANAGER)).toEqual({ ok: true, id: 1 });
	expect(await getOrder(db, 1, SALES)).toMatchObject({
		discount: 50000,
		discountPercent: null,
		itemsTotal: 430000,
		orderTotal: 380000,
		observations: 'Portería 3'
	});
});

test('a past edit of the peso discount still reads', async () => {
	const fixture = createFixture();
	const id = await fixture.order();
	fixture.database
		.prepare(
			`insert into events (entity_type, entity_id, action, actor_username, actor_kind, before, after,
			created_at) values ('ORDER', ?, 'EDITED', 'sales', 'user', '{"discount":0}',
			'{"discount":50000}', 0)`
		)
		.run(id);
	const edit = { order: id, event: await editedEventId(fixture.db, 'ORDER') };
	expect(await getOrderChange(fixture.db, edit, SALES)).toEqual([
		{ label: 'Descuento', change: '$0 → $50.000' }
	]);
});

test("a past edit of a trip, logged with the trip's old notes, still reads", async () => {
	const fixture = createFixture();
	const id = await fixture.order();
	const trip = (address: string, notes: string | null) =>
		JSON.stringify({
			method: 'COMPANY_DELIVERY',
			time: '08:00',
			address_1: address,
			address_2: null,
			carrier: null,
			notes
		});
	fixture.database
		.prepare(
			`insert into events (entity_type, entity_id, action, actor_username, actor_kind, before, after,
			created_at) values ('ORDER', ?, 'EDITED', 'sales', 'user', ?, ?, 0)`
		)
		.run(
			id,
			JSON.stringify({ delivery_attributes: trip('Calle 10', null) }),
			JSON.stringify({ delivery_attributes: trip('Calle 12', 'Portería 3') })
		);
	const edit = { order: id, event: await editedEventId(fixture.db, 'ORDER') };
	expect(await getOrderChange(fixture.db, edit, SALES)).toEqual([
		{ label: 'Dirección de entrega', change: 'Calle 10 → Calle 12' },
		{ label: 'Notas de la entrega', change: '— → Portería 3' }
	]);
});

test('a stored replacement cost that is not whole pesos above zero fails on read', async () => {
	const fixture = createFixture();
	const id = await fixture.product({ name: 'Silla Tiffany' });
	fixture.database
		.prepare('update products set attributes = ? where id = ?')
		.run('{"replacement_cost":-3}', id);
	await expect(getProduct(fixture.db, id, MANAGER)).rejects.toThrow();
});

test("an order's stale incident flag is worked out again by the next save", async () => {
	const fixture = createFixture();
	const chairs = await fixture.product({ name: 'Silla Tiffany dorada', total_quantity: '500' });
	const id = await fixture.order({
		order_items: [{ product_id: chairs, qty: 120, unit_price: 2500 }],
		status: 'DELIVERED'
	});
	const lost = [{ product_id: chairs, qty: 2, outcome: 'LOST' }];
	const input = { order_id: String(id), incident_description: 'Llegaron mojadas', items: lost };
	await saveIncident(fixture.db, input, DRIVER);
	fixture.database.prepare('update orders set has_incident = 0 where id = ?').run(id);
	const recoverable = [{ product_id: chairs, qty: 2, outcome: 'RECOVERABLE' }];
	const correction = {
		order_id: String(id),
		incident_description: 'Llegaron rotas',
		items: recoverable
	};
	expect(await saveIncident(fixture.db, correction, DRIVER)).toMatchObject({ ok: true });
	const row = (column: string, table: string, rowId: number) =>
		Number(
			fixture.database.prepare(`select ${column} from ${table} where id = ?`).get(rowId)?.[column]
		);
	expect(row('has_incident', 'orders', id)).toBe(1);
	expect(row('total_quantity', 'products', chairs)).toBe(500);
});

test('old novedad rows with no Responsable, date or author read as the novedad itself', async () => {
	const fixture = createFixture();
	const chairs = await fixture.product({ name: 'Silla Tiffany dorada', total_quantity: '500' });
	const id = await fixture.order({
		order_items: [{ product_id: chairs, qty: 120, unit_price: 2500 }],
		status: 'DELIVERED'
	});
	const lost = [{ product_id: chairs, qty: 2, outcome: 'LOST' }];
	const input = { order_id: String(id), incident_description: 'Llegaron mojadas', items: lost };
	await saveIncident(fixture.db, input, DRIVER);
	fixture.database
		.prepare(
			"update incidents set responsible_party = 'CLIENT', incident_items = json_array(json_object('product_id', ?, 'name', 'Silla Tiffany dorada', 'qty', 2, 'outcome', 'LOST')) where order_id = ?"
		)
		.run(chairs, id);
	const created = Number(
		fixture.database.prepare('select created_at from incidents').get()?.created_at
	);
	const [incident] = await listIncidents(fixture.db, id, MANAGER);
	expect(incident.items).toMatchObject([
		{
			product_id: chairs,
			name: 'Silla Tiffany dorada',
			qty: 2,
			outcome: 'LOST',
			responsible: 'CLIENT',
			reported_at: created,
			reported_by: 'driver'
		}
	]);
	const lowered = { ...input, items: [{ ...lost[0], qty: 1 }] };
	expect(await saveIncident(fixture.db, lowered, DRIVER)).toMatchObject({ ok: false });
	const kept = { ...input, items: [{ ...lost[0], responsible: 'CLIENT' }] };
	expect(await saveIncident(fixture.db, kept, SALES)).toMatchObject({ ok: true });
});

test('the cuenta de cobro number continues a sequence set by hand, and its orders find it', async () => {
	const fixture = createFixture();
	const orderId = await fixture.order();
	fixture.database.exec("insert into sqlite_sequence (name, seq) values ('receivables', 4793)");
	const issued = { orders: [orderId], payment_terms: 'Contado' };
	expect(await issueReceivable(fixture.db, issued, MANAGER)).toEqual({ ok: true, id: 4794 });
	const order = fixture.database
		.prepare('select receivable_id from orders where id = ?')
		.get(orderId);
	expect(order).toEqual({ receivable_id: 4794 });
});

test("an Event whose record's row is gone still links, under its plain id", async () => {
	const fixture = createFixture();
	fixture.database.exec(
		"insert into events (entity_type, entity_id, action, actor_username, actor_kind, created_at) values ('EMPLOYEE', 99, 'EDITED', 'manager', 'user', 0)"
	);
	const [event] = (await getAuditLog(fixture.db, {}, MANAGER)).events;
	expect(event.link).toEqual({ href: '/personal/99', label: '99' });
});

function payrollForm(draft: Draft, periodStart: string) {
	const values: Record<string, string> = {
		employee_id: String(draft.employeeId),
		period_start: periodStart,
		week_number: String(draft.weekNumber),
		payment_date: draft.paymentDate,
		LOANS: '0',
		OTHER: '0'
	};
	for (const each of draft.earnings) {
		values[each.concept] = String(null === each.qty ? each.amount : each.qty);
	}
	return values;
}

const RECARGO_FESTIVO = ['HOLIDAY_SURCHARGE', 'HOLIDAY_NIGHT_SURCHARGE'];

function dropRecargoFestivo(database: DatabaseSync) {
	const { id, earnings } = database.prepare('select id, earnings from payroll_runs').get() as {
		id: number;
		earnings: string;
	};
	const older = (JSON.parse(earnings) as { concept: string }[]).filter(
		({ concept }) => !RECARGO_FESTIVO.includes(concept)
	);
	database
		.prepare('update payroll_runs set earnings = ? where id = ?')
		.run(JSON.stringify(older), id);
}

async function openPayroll(fixture: ReturnType<typeof createFixture>, employeeId: number) {
	const week = await openWeek(fixture.db, { employeeId, week: '2026-10-12' }, MANAGER);
	return week!.draft!;
}

test('a run paid before one payment form, its movement offset in Caja, stays PAID with no receipt number', async () => {
	const fixture = createFixture();
	const employeeId = Number(
		(await fixture.employee({ roles: ['WAREHOUSE'], start: '2026-07-01' })).employeeId
	);
	const draft = await openPayroll(fixture, employeeId);
	await payPayroll(fixture.db, { ...payrollForm(draft, '2026-10-12'), payment_method: 'CASH' });
	fixture.database
		.prepare(
			`insert into cash_movements (concept, payment_method, amount, movement_date, entity_type, entity_id, reverses_id, receipt_number, attributes, created_at, created_by, updated_at, updated_by)
			select concept, payment_method, -amount, movement_date, entity_type, entity_id, id, 99, attributes, created_at, created_by, updated_at, updated_by from cash_movements`
		)
		.run();
	const week = await openWeek(fixture.db, { employeeId, week: '2026-10-12' }, MANAGER);
	expect(week!.draft).toMatchObject({
		status: 'PAID',
		payment: { movementId: null, receiptNumber: null, method: null }
	});
	const receipt = await getReceipt(fixture.db, { employeeId, week: '2026-10-12' }, MANAGER);
	expect('payment' in receipt && receipt.payment.receiptNumber).toBeNull();
	expect(
		await listPayrollRuns(fixture.db, { from: '2026-10-01', to: '2026-10-31' }, MANAGER)
	).toMatchObject({
		runs: [{ status: 'PAID' }]
	});
});

test('a settlement paid before recargo festivo reads back and prints as stored, without its rows', async () => {
	const fixture = createFixture();
	const employeeId = Number(
		(await fixture.employee({ roles: ['WAREHOUSE'], start: '2026-07-01' })).employeeId
	);
	const draft = await openPayroll(fixture, employeeId);
	const paid = { ...payrollForm(draft, '2026-10-12'), payment_method: 'CASH' };
	expect(await payPayroll(fixture.db, paid)).toMatchObject({ ok: true });
	dropRecargoFestivo(fixture.database);
	const receipt = await getReceipt(fixture.db, { employeeId, week: '2026-10-12' }, MANAGER);
	if ('missing' in receipt) {
		throw new Error('No receipt');
	}
	expect(receipt.draft.earnings.map(({ concept }) => concept)).toEqual([
		'DAYS_WORKED',
		'SUNDAY_REST',
		'HOLIDAY_OVERTIME_DAY',
		'HOLIDAY_OVERTIME_NIGHT',
		'OVERTIME_DAY',
		'OVERTIME_NIGHT',
		'NIGHT_SURCHARGE',
		'TRANSPORT_ALLOWANCE',
		'NON_SALARY_BONUS'
	]);
	expect(receipt.draft.totalEarnings).toBe(draft.totalEarnings);
	expect(receipt.draft.netPay).toBe(draft.netPay);
});

async function workedSundayMorning(fixture: ReturnType<typeof createFixture>): Promise<number> {
	const employeeId = Number(
		(await fixture.employee({ roles: ['WAREHOUSE'], start: '2026-07-01' })).employeeId
	);
	for (const [punch, hour] of [
		['morningIn', '8'],
		['morningOut', '10']
	]) {
		const input = {
			employee_id: String(employeeId),
			work_date: '2026-10-11',
			punch,
			hour,
			minute: '0',
			period: 'am'
		};
		expect(await saveEmployeePunch(fixture.db, input, MANAGER)).toMatchObject({ ok: true });
	}
	return employeeId;
}

test('a draft saved before recargo festivo derives its rows from the hours log on opening', async () => {
	const fixture = createFixture();
	const employeeId = await workedSundayMorning(fixture);
	const draft = await openPayroll(fixture, employeeId);
	expect(await saveDraft(fixture.db, payrollForm(draft, '2026-10-12'), MANAGER)).toEqual({
		ok: true
	});
	dropRecargoFestivo(fixture.database);
	const reopened = await openPayroll(fixture, employeeId);
	expect(reopened.earnings.find(({ concept }) => 'HOLIDAY_SURCHARGE' === concept)).toMatchObject({
		qty: 2,
		derivedQty: 2,
		amount: 31683
	});
});

test("a draft saved before recargo festivo re-derives a corrected holiday overtime too, so the jornada isn't paid twice", async () => {
	const fixture = createFixture();
	const employeeId = await workedSundayMorning(fixture);
	const draft = await openPayroll(fixture, employeeId);
	const corrected = { ...payrollForm(draft, '2026-10-12'), HOLIDAY_OVERTIME_DAY: '2' };
	expect(await saveDraft(fixture.db, corrected, MANAGER)).toEqual({ ok: true });
	dropRecargoFestivo(fixture.database);
	const reopened = await openPayroll(fixture, employeeId);
	const rowOf = (concept: string) => reopened.earnings.find((each) => concept === each.concept);
	expect(rowOf('HOLIDAY_SURCHARGE')).toMatchObject({ qty: 2, derivedQty: 2 });
	expect(rowOf('HOLIDAY_OVERTIME_DAY')).toMatchObject({ qty: 0, derivedQty: 0 });
});

function seedLoginTabs(stored: DatabaseSync) {
	const people = [
		['1036452118', 'Carlos Ospina', 'carlos', '["DRIVER"]'],
		['1036452119', 'Ana Restrepo', 'ana', '["SALES"]'],
		['1036452120', 'Gloria Mejía', 'gerente', '["MANAGER"]']
	];
	for (const [index, [documentId, name, username, roles]] of people.entries()) {
		stored.exec(
			`insert into contacts (phone, full_name, document_id, created_at, created_by, updated_at, updated_by) values ('57310442889${index}', '${name}', '${documentId}', ${AUDIT})`
		);
		stored.exec(
			`insert into employees (contact_id, created_at, created_by, updated_at, updated_by) values (${index + 1}, ${AUDIT})`
		);
		stored.exec(
			`insert into users (username, roles, employee_id, password_hash, password_salt, password_iterations, created_at, created_by, updated_at, updated_by) values ('${username}', '${roles}', ${index + 1}, 'hash', 'salt', 1, ${AUDIT})`
		);
	}
	stored.exec(
		`insert into users (username, roles, employee_id, password_hash, password_salt, password_iterations, created_at, created_by, updated_at, updated_by) values ('jefe', '["ADMIN"]', null, 'hash', 'salt', 1, ${AUDIT})`
	);
	const insert = stored.prepare(
		`insert into cash_movements (concept, payment_method, amount, movement_date, entity_type, entity_id, attributes, reverses_id, receipt_number, created_at, created_by, updated_at, updated_by) values (?, 'CASH', ?, '2026-11-20', ?, ?, ?, ?, ?, 0, ?, 0, ?)`
	);
	const movements: [string, number, string | null, string, number | null, string][] = [
		['INSTALLMENT', 680000, 'ORDER', '{}', null, 'carlos'],
		[
			'SUPPLIES_EXPENSE',
			-85000,
			null,
			'{"description":"Jabón","paid_by":"carlos"}',
			null,
			'gerente'
		],
		['SUPPLIES_EXPENSE', 85000, null, '{"description":"Jabón"}', 2, 'gerente'],
		['OTHER_EXPENSE', -10000, null, '{"description":"Bolsas"}', null, 'jefe'],
		['INSTALLMENT', 100000, 'ORDER', '{}', null, 'ana']
	];
	for (const [
		index,
		[concept, amount, entityType, attributes, reverses, by]
	] of movements.entries()) {
		const entityId = null === entityType ? null : 1;
		insert.run(concept, amount, entityType, entityId, attributes, reverses, index + 1, by, by);
	}
	const handover = stored.prepare(
		`insert into cash_handovers (user_id, amount, handover_date, created_at, created_by, updated_at, updated_by) values (?, ?, '2026-11-20', 0, ?, 0, ?)`
	);
	handover.run(1, 500000, 'gerente', 'gerente');
	handover.run(2, 50000, 'jefe', 'jefe');
}

test("tabs' migration moves each movement's tab and each handover to the login's employee, figures unchanged", async () => {
	const tabsMigration = MIGRATION_FILES.find((file) => file.startsWith('0007_'))!;
	const { db, database: stored } = createMemoryD1({ before: '0007_' });
	seedLoginTabs(stored);
	stored.exec(readFileSync(`migrations/${tabsMigration}`, 'utf8'));
	const attributes = stored.prepare('select attributes from cash_movements order by id').all();
	expect(attributes.map((row) => JSON.parse(String(row.attributes)))).toEqual([
		{ holder_employee_id: 1 },
		{ description: 'Jabón', paid_by: 'carlos', paid_by_employee_id: 1, holder_employee_id: 1 },
		{ description: 'Jabón', holder_employee_id: 1 },
		{ description: 'Bolsas' },
		{ holder_employee_id: 2 }
	]);
	expect(listColumnsOf(stored, 'cash_handovers')).not.toContain('user_id');
	expect(
		stored.prepare('select employee_id, amount, attributes from cash_handovers').all()
	).toEqual([
		{ employee_id: 1, amount: 500000, attributes: '{"receiver_employee_id":3}' },
		{ employee_id: 2, amount: 50000, attributes: '{}' }
	]);
	const carlos = await getCashStatement(db, { employee_id: 1 }, MANAGER);
	const ana = await getCashStatement(db, { employee_id: 2 }, MANAGER);
	expect(carlos?.closing).toBe(180000);
	expect(ana?.closing).toBe(50000);
	expect(() =>
		stored.exec(
			`insert into cash_handovers (employee_id, amount, handover_date, created_at, created_by, updated_at, updated_by) values (1, 0, '2026-11-21', ${AUDIT})`
		)
	).not.toThrow();
	expect(() =>
		stored.exec(
			`insert into cash_handovers (employee_id, amount, handover_date, created_at, created_by, updated_at, updated_by) values (1, -1, '2026-11-21', ${AUDIT})`
		)
	).toThrow(/CHECK/);
});

const CARLOS_ATTRIBUTES = '{"employee_id":1,"employee_name":"Carlos Ospina"}';

function seedTripNotes(stored: DatabaseSync) {
	stored.exec(
		`insert into contacts (phone, full_name, document_id, created_at, created_by, updated_at, updated_by) values ('573104428890', 'Carlos Ospina', '1036452118', ${AUDIT})`
	);
	stored.exec(
		`insert into employees (contact_id, created_at, created_by, updated_at, updated_by) values (1, ${AUDIT})`
	);
	for (const [username, employeeId] of [
		['carlos', 1],
		['jefe', null]
	]) {
		stored.exec(
			`insert into users (username, roles, employee_id, password_hash, password_salt, password_iterations, created_at, created_by, updated_at, updated_by) values ('${username}', '["DRIVER"]', ${employeeId}, 'hash', 'salt', 1, ${AUDIT})`
		);
	}
	const client = '{"name":"Carlos Ospina","phone":"573104428890","whatsapp":null}';
	const lines =
		'[{"product_id":1,"name":"Silla Tiffany dorada","qty":10,"list_price":2500,"unit_price":2500,"line_total":25000}]';
	const trip = (method: string, notes: string | null) =>
		JSON.stringify({
			method,
			time: null,
			address_1: 'Calle 10',
			address_2: null,
			carrier: null,
			notes
		});
	const insertOrder = stored.prepare(
		`insert into orders (public_token, client_id, status, event_date, delivery_date, pickup_date, rental_days, client_attributes, delivery_attributes, pickup_attributes, order_items, items_total, order_total, attributes, created_at, created_by, updated_at, updated_by) values (?, 1, 'COMPLETED', '2026-08-15', '2026-08-14', '2026-08-16', 1, ?, ?, ?, ?, 25000, 25000, '{}', 0, 'ana', ?, ?)`
	);
	const orders: [string, string | null, string | null, number, string][] = [
		['legacyorder01', 'Portería cerrada', 'Llamar antes', 1786000000, 'carlos'],
		['legacyorder02', null, 'Faltó un mantel', 1786100000, 'jefe'],
		['legacyorder03', null, null, 1786200000, 'carlos']
	];
	for (const [token, delivery, pickup, updatedAt, updatedBy] of orders) {
		insertOrder.run(
			token,
			client,
			trip('COMPANY_DELIVERY', delivery),
			trip('COMPANY_PICKUP', pickup),
			lines,
			updatedAt,
			updatedBy
		);
	}
}

test("notas' migration turns each trip's note into a nota by the order's last editor, and drops the key", async () => {
	const { db, database: stored } = createMemoryD1({ before: '0008_' });
	seedTripNotes(stored);
	for (const file of MIGRATION_FILES.filter((each) => each >= '0008_')) {
		stored.exec(readFileSync(`migrations/${file}`, 'utf8'));
	}
	const thread = async (id: number) => (await getOrderDetail(db, id, MANAGER))?.notes;
	const unchanged = { editedAt: null, canChange: false };
	expect(await thread(1)).toEqual([
		{ ...unchanged, id: 2, text: 'Llamar antes', author: 'Carlos Ospina', createdAt: 1786000000 },
		{
			...unchanged,
			id: 1,
			text: 'Portería cerrada',
			author: 'Carlos Ospina',
			createdAt: 1786000000
		}
	]);
	expect(await thread(2)).toEqual([
		{ ...unchanged, id: 3, text: 'Faltó un mantel', author: 'jefe', createdAt: 1786100000 }
	]);
	expect(await thread(3)).toEqual([]);
	for (const id of [1, 2, 3]) {
		const { delivery, pickup } = (await getOrder(db, id, SALES))!;
		expect(delivery).not.toHaveProperty('notes');
		expect(pickup).not.toHaveProperty('notes');
	}
	expect(
		stored.prepare('select attributes, created_by, updated_by from notes order by id').all()
	).toEqual([
		{ attributes: CARLOS_ATTRIBUTES, created_by: 'carlos', updated_by: 'carlos' },
		{ attributes: CARLOS_ATTRIBUTES, created_by: 'carlos', updated_by: 'carlos' },
		{ attributes: '{}', created_by: 'jefe', updated_by: 'jefe' }
	]);
});

test("notas' migration turns each contact's notes into a nota by its last editor, and drops the key", async () => {
	const { db, database: stored } = createMemoryD1({ before: '0008_' });
	const insertContact = stored.prepare(
		`insert into contacts (phone, full_name, document_id, attributes, created_at, created_by, updated_at, updated_by) values (?, ?, ?, ?, 0, 'ana', ?, ?)`
	);
	const contacts: [string, string, string, number, string][] = [
		['Carlos Ospina', '1036452118', '{}', 1786000000, 'carlos'],
		[
			'Luz Marina',
			'43987125',
			'{"email":"luz@gmail.com","notes":"Llamar después de las 2"}',
			1786100000,
			'carlos'
		],
		['Wilson Muñoz', '98552017', '{"notes":"Solo efectivo"}', 1786200000, 'jefe'],
		['Postobón', '8909039395', '{"notes":"  "}', 1786300000, 'jefe']
	];
	for (const [index, [name, document, attributes, updatedAt, updatedBy]] of contacts.entries()) {
		insertContact.run(`57310442889${index}`, name, document, attributes, updatedAt, updatedBy);
	}
	stored.exec(
		`insert into employees (contact_id, created_at, created_by, updated_at, updated_by) values (1, ${AUDIT})`
	);
	for (const [username, employeeId] of [
		['carlos', 1],
		['jefe', null]
	]) {
		stored.exec(
			`insert into users (username, roles, employee_id, password_hash, password_salt, password_iterations, created_at, created_by, updated_at, updated_by) values ('${username}', '["SALES"]', ${employeeId}, 'hash', 'salt', 1, ${AUDIT})`
		);
	}
	for (const file of MIGRATION_FILES.filter((each) => each >= '0008_')) {
		stored.exec(readFileSync(`migrations/${file}`, 'utf8'));
	}
	const thread = async (id: number) => (await getContact(db, id, MANAGER))?.notes;
	const unchanged = { editedAt: null, canChange: false };
	expect(await thread(1)).toEqual([]);
	expect(await thread(2)).toEqual([
		{
			...unchanged,
			id: 1,
			text: 'Llamar después de las 2',
			author: 'Carlos Ospina',
			createdAt: 1786100000
		}
	]);
	expect(await thread(3)).toEqual([
		{ ...unchanged, id: 2, text: 'Solo efectivo', author: 'jefe', createdAt: 1786200000 }
	]);
	expect(await thread(4)).toEqual([]);
	expect(await getContact(db, 2, SALES)).toMatchObject({ email: 'luz@gmail.com' });
	expect(stored.prepare('select attributes from contacts order by id').all()).toEqual([
		{ attributes: '{}' },
		{ attributes: '{"email":"luz@gmail.com"}' },
		{ attributes: '{}' },
		{ attributes: '{}' }
	]);
	expect(stored.prepare('select attributes, created_by from notes order by id').all()).toEqual([
		{ attributes: CARLOS_ATTRIBUTES, created_by: 'carlos' },
		{ attributes: '{}', created_by: 'jefe' }
	]);
});

test("notas' migration turns each movement's notes into a nota by its last editor, and drops the key", async () => {
	const { db, database: stored } = createMemoryD1({ before: '0008_' });
	stored.exec(
		`insert into contacts (phone, full_name, document_id, created_at, created_by, updated_at, updated_by) values ('573104428890', 'Gloria Restrepo', '43512876', ${AUDIT})`
	);
	stored.exec(
		`insert into employees (contact_id, created_at, created_by, updated_at, updated_by) values (1, ${AUDIT})`
	);
	for (const [username, employeeId] of [
		['gloria', 1],
		['jefe', null]
	]) {
		stored.exec(
			`insert into users (username, roles, employee_id, password_hash, password_salt, password_iterations, created_at, created_by, updated_at, updated_by) values ('${username}', '["MANAGER"]', ${employeeId}, 'hash', 'salt', 1, ${AUDIT})`
		);
	}
	const insertMovement = stored.prepare(
		`insert into cash_movements (concept, payment_method, amount, movement_date, payee, attributes, receipt_number, created_at, created_by, updated_at, updated_by) values ('OTHER_EXPENSE', 'TRANSFER', -45000, '2026-10-17', 'Almacén La Gloria', ?, ?, 0, 'ana', ?, ?)`
	);
	const movements: [string, number, string][] = [
		['{"description":"Jabón","bank_account":"Nequi 300","notes":"Con IVA"}', 1786000000, 'gloria'],
		['{"description":"Bombillos","notes":"El valor era $85.000"}', 1786100000, 'jefe'],
		['{"description":"Arriendo"}', 1786200000, 'gloria']
	];
	for (const [index, [attributes, updatedAt, updatedBy]] of movements.entries()) {
		insertMovement.run(attributes, index + 1, updatedAt, updatedBy);
	}
	for (const file of MIGRATION_FILES.filter((each) => each >= '0008_')) {
		stored.exec(readFileSync(`migrations/${file}`, 'utf8'));
	}
	const thread = async (id: number) => (await getMovement(db, id, MANAGER))?.notes;
	const unchanged = { editedAt: null, canChange: false };
	expect(await thread(1)).toEqual([
		{ ...unchanged, id: 1, text: 'Con IVA', author: 'Gloria Restrepo', createdAt: 1786000000 }
	]);
	expect(await thread(2)).toEqual([
		{ ...unchanged, id: 2, text: 'El valor era $85.000', author: 'jefe', createdAt: 1786100000 }
	]);
	expect(await thread(3)).toEqual([]);
	expect(await getMovement(db, 1, MANAGER)).toMatchObject({
		description: 'Jabón',
		bankAccount: 'Nequi 300'
	});
	expect(stored.prepare('select attributes from cash_movements order by id').all()).toEqual([
		{ attributes: '{"description":"Jabón","bank_account":"Nequi 300"}' },
		{ attributes: '{"description":"Bombillos"}' },
		{ attributes: '{"description":"Arriendo"}' }
	]);
	expect(stored.prepare('select attributes, created_by from notes order by id').all()).toEqual([
		{ attributes: '{"employee_id":1,"employee_name":"Gloria Restrepo"}', created_by: 'gloria' },
		{ attributes: '{}', created_by: 'jefe' }
	]);
});

test("observaciones' migration turns each order's notes into a nota and each quote's into its observaciones", async () => {
	const { db, database: stored } = createMemoryD1({ before: '0008_' });
	seedTripNotes(stored);
	stored.exec(`update orders set attributes = '{"notes":"Cliente difícil","discount_percent":10}' where id = 1;
		update orders set attributes = '{"notes":"  "}' where id = 3;`);
	const client = '{"name":"Carlos Ospina","phone":"573104428890","whatsapp":null}';
	const lines =
		'[{"product_id":1,"name":"Silla Tiffany dorada","qty":10,"list_price":2500,"unit_price":2500,"line_total":25000}]';
	const insertQuote = stored.prepare(
		`insert into quotes (public_token, client_id, valid_until, rental_days, client_attributes, quote_items, items_total, quote_total, attributes, created_at, created_by, updated_at, updated_by) values (?, 1, '2026-12-01', 1, ?, ?, 25000, 25000, ?, ${AUDIT})`
	);
	const attributes = '{"address_1":"Calle 10","notes":"Incluye montaje"}';
	insertQuote.run('legacyquote01', client, lines, attributes);
	insertQuote.run('legacyquote02', client, lines, '{}');
	const insertEdit = stored.prepare(
		`insert into events (entity_type, entity_id, action, actor_username, actor_kind, before, after, created_at) values (?, 1, 'EDITED', 'jefe', 'user', ?, ?, 0)`
	);
	insertEdit.run(
		'ORDER',
		'{"attributes":"{}"}',
		'{"attributes":"{\\"notes\\":\\"Cliente difícil\\"}"}'
	);
	insertEdit.run(
		'QUOTE',
		'{"attributes":"{\\"notes\\":\\"Con montaje\\"}"}',
		'{"attributes":"{\\"notes\\":\\"Incluye montaje\\"}"}'
	);
	for (const file of MIGRATION_FILES.filter((each) => each >= '0008_')) {
		stored.exec(readFileSync(`migrations/${file}`, 'utf8'));
	}
	const order = await getOrderDetail(db, 1, MANAGER);
	expect(order?.observations).toBeNull();
	expect(order?.discountPercent).toBe(10);
	expect(order?.notes[0]).toEqual({
		id: 4,
		text: 'Cliente difícil',
		author: 'Carlos Ospina',
		createdAt: 1786000000,
		editedAt: null,
		canChange: false
	});
	expect((await getOrderDetail(db, 3, MANAGER))?.notes).toEqual([]);
	expect(stored.prepare('select attributes from orders order by id').all()).toEqual([
		{ attributes: '{"discount_percent":10}' },
		{ attributes: '{}' },
		{ attributes: '{}' }
	]);
	expect(await getQuote(db, 1, SALES)).toMatchObject({
		address1: 'Calle 10',
		observations: 'Incluye montaje'
	});
	expect((await getQuote(db, 2, SALES))?.observations).toBeNull();
	expect(stored.prepare('select count(*) as total from notes').get()).toEqual({ total: 4 });
	expect(await getOrderChange(db, { order: 1, event: 1 }, SALES)).toEqual([
		{ label: 'Notas', change: '— → Cliente difícil' }
	]);
	expect(await getQuoteChange(db, { quote: 1, event: 2 }, SALES)).toEqual([
		{ label: 'Observaciones para el cliente', change: 'Con montaje → Incluye montaje' }
	]);
});

test('an order whose trips hold an unmarked exact time still saves for Ventas, the time kept as it is', async () => {
	const fixture = createFixture();
	const clientId = await fixture.contact({ full_name: 'Luz Marina Restrepo' });
	const productId = await fixture.product();
	const trip = (method: string, time: string) => ({ method, time, address_1: 'Calle 10' });
	const brief = {
		client_id: clientId,
		client_name: 'Luz Marina Restrepo',
		client_phone: '310 442 8890',
		event_date: '2030-06-15',
		delivery_date: '2030-06-14',
		pickup_date: '2030-06-16',
		rental_days: 1,
		order_items: [{ product_id: productId, qty: 1, unit_price: 10000 }],
		transport_cost: 0,
		deposit_amount: 0
	};
	const id = await fixture.order(brief);
	fixture.database
		.prepare(
			"update orders set delivery_attributes = json_set(delivery_attributes, '$.time', '09:15'), pickup_attributes = json_set(pickup_attributes, '$.time', '16:45')"
		)
		.run();
	const edited = {
		...brief,
		id,
		rental_days: 2,
		delivery_attributes: trip('COMPANY_DELIVERY', '09:15'),
		pickup_attributes: trip('COMPANY_PICKUP', '16:45')
	};
	expect(await updateOrder(fixture.db, edited, SALES)).toMatchObject({ ok: true });
	const after = await getOrderDetail(fixture.db, id, SALES);
	expect(after?.delivery).toMatchObject({ time: '09:15' });
	expect(after?.pickup).toMatchObject({ time: '16:45' });
	expect(after?.delivery).not.toHaveProperty('driver_set');
	const moved = { ...edited, pickup_date: '2030-06-17' };
	expect(await updateOrder(fixture.db, moved, SALES)).toMatchObject({ ok: true });
	const later = await getOrderDetail(fixture.db, id, SALES);
	expect(later?.pickup).toMatchObject({ time: '16:45' });
	expect(later?.pickup).not.toHaveProperty('driver_set');
});

test('an old order with no trip time keeps it when Despachos saves an empty clock, and refuses a half-typed one', async () => {
	const fixture = createFixture();
	const id = await fixture.order();
	fixture.database
		.prepare(
			"update orders set delivery_attributes = json_set(delivery_attributes, '$.time', json('null')), pickup_attributes = json_set(pickup_attributes, '$.time', json('null'))"
		)
		.run();
	const moved = { id, delivery_date: '2030-06-13', delivery_time: null };
	expect(await rescheduleTrips(fixture.db, moved, MANAGER)).toMatchObject({ ok: true });
	const after = await getOrderDetail(fixture.db, id, MANAGER);
	expect(after?.deliveryDate).toBe('2030-06-13');
	expect(after?.delivery.time ?? null).toBeNull();
	expect(await rescheduleTrips(fixture.db, { id, delivery_time: ':15' }, MANAGER)).toMatchObject({
		ok: false,
		errors: { delivery_time: 'Escribe la hora' }
	});
});

test('an old order whose locked trip has no time refuses only a blank deposit, and saves with it typed', async () => {
	const fixture = createFixture();
	const brief = { transport_cost: 0, deposit_amount: 0 };
	const id = await fixture.order({ ...brief, status: 'DELIVERED' });
	fixture.database
		.prepare(
			"update orders set delivery_attributes = json_set(delivery_attributes, '$.time', json('null'))"
		)
		.run();
	const old = await getOrderDetail(fixture.db, id, SALES);
	const trip = (kind: 'delivery' | 'pickup') => ({
		method: old![kind].method,
		time: old![kind].time ?? null,
		address_1: old![kind].address_1
	});
	const form = {
		client_id: old!.clientId,
		client_name: old!.client.name,
		event_date: old!.eventDate,
		delivery_date: old!.deliveryDate,
		pickup_date: old!.pickupDate,
		rental_days: old!.rentalDays,
		order_items: old!.items.map((item) => ({
			product_id: item.product_id,
			qty: item.qty,
			unit_price: item.unit_price
		})),
		transport_cost: 0,
		delivery_attributes: trip('delivery'),
		pickup_attributes: trip('pickup'),
		id
	};
	const blank = await updateOrder(fixture.db, { ...form, deposit_amount: undefined }, SALES);
	expect(blank).toMatchObject({ ok: false });
	expect(Object.keys((blank as { errors: object }).errors)).toEqual(['deposit_amount']);
	expect(await updateOrder(fixture.db, { ...form, deposit_amount: 0 }, SALES)).toMatchObject({
		ok: true
	});
});

test('an old unmarked exact time retyped on the same date is no change, and a new date saves it marked', async () => {
	const fixture = createFixture();
	const id = await fixture.order();
	fixture.database
		.prepare(
			"update orders set pickup_attributes = json_remove(json_set(pickup_attributes, '$.time', '10:30'), '$.driver_set')"
		)
		.run();
	const same = { id, pickup_time: '10:30' };
	expect(await rescheduleTrips(fixture.db, same, MANAGER)).toMatchObject({
		ok: false,
		message: 'No cambiaste nada'
	});
	const moved = { id, pickup_date: '2030-06-17', pickup_time: '10:30' };
	expect(await rescheduleTrips(fixture.db, moved, MANAGER)).toMatchObject({ ok: true });
	const after = await getOrderDetail(fixture.db, id, MANAGER);
	expect(after?.pickup).toMatchObject({ time: '10:30', driver_set: true });
});

const QUOTE_CLIENT = '{"name":"Carlos Ospina","phone":"573104428890","whatsapp":null}';
const QUOTE_LINES =
	'[{"product_id":1,"name":"Silla Tiffany dorada","qty":10,"list_price":2500,"unit_price":2500,"line_total":25000}]';

type OldQuote = {
	token: string;
	orderId: number | null;
	validUntil: string;
	transportedBy: 'COMPANY' | 'CLIENT';
	cancelledAt: number | null;
	attributes: string;
};

function seedOldQuotes(stored: DatabaseSync) {
	seedTripNotes(stored);
	stored.exec(
		`insert into products (name, category, rental_price, total_quantity, created_at, created_by, updated_at, updated_by) values ('Silla Tiffany dorada', 'CHAIRS_TABLES', 2500, 500, ${AUDIT})`
	);
	stored.exec(readFileSync('scripts/settings-defaults.sql', 'utf8'));
	const insert = stored.prepare(
		`insert into quotes (public_token, client_id, order_id, cancelled_at, event_date, valid_until, rental_days, client_attributes, quote_items, items_total, transport_cost, transported_by, quote_total, attributes, created_at, created_by, updated_at, updated_by) values (?, 1, ?, ?, '2026-12-12', ?, 1, ?, ?, 25000, 5000, ?, 30000, ?, 1786000000, 'ana', 1786100000, 'jefe')`
	);
	const quotes: OldQuote[] = [
		{
			token: 'oldquote000a',
			orderId: null,
			validUntil: '2026-12-01',
			transportedBy: 'COMPANY',
			cancelledAt: null,
			attributes: '{}'
		},
		{
			token: 'oldquote000b',
			orderId: 1,
			validUntil: '2026-11-20',
			transportedBy: 'CLIENT',
			cancelledAt: null,
			attributes: '{"address_1":"Calle 10","observations":"Con montaje","discount_percent":10}'
		},
		{
			token: 'oldquote000c',
			orderId: null,
			validUntil: '2026-11-25',
			transportedBy: 'CLIENT',
			cancelledAt: 1793545200,
			attributes: '{"address_1":"Calle 10","address_2":"Piso 2","discount":2000}'
		},
		{
			token: 'oldquote000d',
			orderId: null,
			validUntil: '2027-01-31',
			transportedBy: 'COMPANY',
			cancelledAt: null,
			attributes: '{"observations":"Sin cambios"}'
		}
	];
	for (const quote of quotes) {
		insert.run(
			quote.token,
			quote.orderId,
			quote.cancelledAt,
			quote.validUntil,
			QUOTE_CLIENT,
			QUOTE_LINES,
			quote.transportedBy,
			quote.attributes
		);
	}
	const insertEvent = stored.prepare(
		`insert into events (entity_type, entity_id, action, actor_username, actor_kind, before, after, created_at) values ('QUOTE', ?, ?, 'jefe', 'user', ?, ?, ?)`
	);
	insertEvent.run(
		1,
		'CREATED',
		null,
		'{"valid_until":"2026-12-01","transported_by":"COMPANY","attributes":"{}"}',
		1
	);
	insertEvent.run(
		1,
		'EDITED',
		'{"valid_until":"2026-12-01","transported_by":"COMPANY"}',
		'{"valid_until":"2026-12-15","transported_by":"CLIENT"}',
		2
	);
	insertEvent.run(
		2,
		'EDITED',
		'{"attributes":"{\\"observations\\":\\"Sin montaje\\"}"}',
		'{"attributes":"{\\"observations\\":\\"Con montaje\\"}"}',
		3
	);
	insertEvent.run(3, 'CANCELLED', '{"cancelled_at":null}', '{"cancelled_at":1793545200}', 4);
}

function migrateInsideTransaction(stored: DatabaseSync, file: string) {
	stored.exec('begin');
	stored.exec(readFileSync(`migrations/${file}`, 'utf8'));
	stored.exec('commit');
}

function countRows(stored: DatabaseSync): Record<string, number> {
	const tables = stored
		.prepare("select name from sqlite_master where type = 'table' and name not glob 'sqlite_*'")
		.all()
		.map((row) => String(row.name))
		.filter((name) => 'quotes' !== name);
	return Object.fromEntries(
		tables.map((name) => [
			name,
			Number(stored.prepare(`select count(*) as total from ${name}`).get()?.total)
		])
	);
}

test("quotes' attributes migration keeps every quote, its columns and its keys, with foreign keys on", async () => {
	const file = MIGRATION_FILES.find((each) => each.startsWith('0010_'))!;
	const { db, database: stored } = createMemoryD1({ before: '0010_' });
	seedOldQuotes(stored);
	const columnsKept = (
		await Promise.all(
			[1, 2, 3, 4].map(async (id) =>
				stored
					.prepare(
						`select id, public_token, client_id, order_id, event_date, rental_days, client_attributes, quote_items, items_total, transport_cost, quote_total, created_at, created_by, updated_at, updated_by from quotes where id = ${id}`
					)
					.get()
			)
		)
	).map((row) => JSON.stringify(row));
	const rowsBefore = countRows(stored);
	const eventsBefore = stored.prepare('select * from events order by id').all();
	stored.exec('pragma foreign_keys = on');
	migrateInsideTransaction(stored, file);
	expect(stored.prepare('pragma foreign_keys').get()).toEqual({ foreign_keys: 1 });
	expect(stored.prepare('pragma foreign_key_check').all()).toEqual([]);
	const referencing = stored
		.prepare(
			`select m.name from sqlite_master as m, pragma_foreign_key_list(m.name) as fk where m.type = 'table' and fk."table" = 'quotes'`
		)
		.all();
	expect(referencing).toEqual([]);
	expect(countRows(stored)).toEqual(rowsBefore);
	expect(stored.prepare('select * from events order by id').all()).toEqual(eventsBefore);
	expect(listColumnsOf(stored, 'quotes')).toEqual([
		'id',
		'public_token',
		'client_id',
		'order_id',
		'event_date',
		'rental_days',
		'client_attributes',
		'quote_items',
		'items_total',
		'transport_cost',
		'quote_total',
		'attributes',
		'created_at',
		'created_by',
		'updated_at',
		'updated_by'
	]);
	const columnsAfter = [1, 2, 3, 4].map((id) =>
		JSON.stringify(
			stored
				.prepare(
					`select id, public_token, client_id, order_id, event_date, rental_days, client_attributes, quote_items, items_total, transport_cost, quote_total, created_at, created_by, updated_at, updated_by from quotes where id = ${id}`
				)
				.get()
		)
	);
	expect(columnsAfter).toEqual(columnsKept);
	const attributes = stored
		.prepare('select attributes from quotes order by id')
		.all()
		.map((row) => JSON.parse(String(row.attributes)));
	expect(attributes).toEqual([
		{ transported_by: 'COMPANY', valid_until: '2026-12-01' },
		{
			address_1: 'Calle 10',
			observations: 'Con montaje',
			discount_percent: 10,
			transported_by: 'CLIENT',
			valid_until: '2026-11-20'
		},
		{
			address_1: 'Calle 10',
			address_2: 'Piso 2',
			discount: 2000,
			transported_by: 'CLIENT',
			valid_until: '2026-11-25',
			cancelled_at: 1793545200
		},
		{ observations: 'Sin cambios', transported_by: 'COMPANY', valid_until: '2027-01-31' }
	]);
	expect(attributes.filter((each) => 'cancelled_at' in each)).toHaveLength(1);
	const indexes = stored
		.prepare("select name from pragma_index_list('quotes') order by name")
		.all()
		.map((row) => row.name);
	expect(indexes).toEqual([
		'quotes_client_id',
		'quotes_order_id_unique',
		'quotes_public_token_unique'
	]);
	expect(await getQuote(db, 1, SALES)).toMatchObject({
		state: 'EXPIRED',
		validUntil: '2026-12-01',
		transportedBy: 'COMPANY'
	});
	expect(await getQuote(db, 2, SALES)).toMatchObject({
		state: 'CONVERTED',
		orderId: 1,
		validUntil: '2026-11-20',
		transportedBy: 'CLIENT',
		address1: 'Calle 10',
		observations: 'Con montaje',
		discountPercent: 10
	});
	expect(await getQuote(db, 3, SALES)).toMatchObject({
		state: 'CANCELLED',
		validUntil: '2026-11-25',
		transportedBy: 'CLIENT',
		address2: 'Piso 2',
		discount: 2000
	});
	const states = (await listQuotes(db, { from: '', to: '' }, SALES)).quotes.map(
		({ id, state, validUntil }) => [id, state, validUntil]
	);
	expect(states).toEqual([
		[4, 'VALID', '2027-01-31'],
		[3, 'CANCELLED', '2026-11-25'],
		[2, 'CONVERTED', '2026-11-20'],
		[1, 'EXPIRED', '2026-12-01']
	]);
});

test("events before and after quotes' attributes migration show the same changes, and cancelling keeps the terms", async () => {
	const { db, database: stored } = createMemoryD1({ before: '0010_' });
	seedOldQuotes(stored);
	migrateInsideTransaction(
		stored,
		MIGRATION_FILES.find((each) => each.startsWith('0010_'))!
	);
	const oldTerms = [
		{ label: 'Válida hasta', change: '1 dic 2026 → 15 dic 2026' },
		{ label: 'Quién transporta', change: 'La empresa → El cliente' }
	];
	expect(await getQuoteChange(db, { quote: 1, event: 2 }, SALES)).toEqual(oldTerms);
	expect(await getQuoteChange(db, { quote: 2, event: 3 }, SALES)).toEqual([
		{ label: 'Observaciones para el cliente', change: 'Sin montaje → Con montaje' }
	]);
	const form = {
		id: 4,
		client_id: 1,
		client_name: 'Carlos Ospina',
		event_date: '2026-12-12',
		valid_until: '2027-02-10',
		rental_days: 1,
		quote_items: [{ product_id: 1, qty: 10, unit_price: 2500 }],
		transport_cost: 5000,
		transported_by: 'CLIENT',
		observations: 'Sin cambios'
	};
	expect(await updateQuote(db, form, SALES)).toEqual({ ok: true, id: 4 });
	const edit = stored
		.prepare(
			"select id from events where entity_type = 'QUOTE' and entity_id = 4 and action = 'EDITED'"
		)
		.get() as { id: number };
	expect(await getQuoteChange(db, { quote: 4, event: edit.id }, SALES)).toEqual([
		{ label: 'Válida hasta', change: '31 ene 2027 → 10 feb 2027' },
		{ label: 'Quién transporta', change: 'La empresa → El cliente' }
	]);
	const editedAgain = { ...form, observations: 'Con otra nota', valid_until: '2027-02-10' };
	expect(await updateQuote(db, editedAgain, SALES)).toEqual({ ok: true, id: 4 });
	const second = stored
		.prepare(
			"select id from events where entity_type = 'QUOTE' and entity_id = 4 and action = 'EDITED' order by id desc"
		)
		.get() as { id: number };
	expect(await getQuoteChange(db, { quote: 4, event: second.id }, SALES)).toEqual([
		{ label: 'Observaciones para el cliente', change: 'Sin cambios → Con otra nota' }
	]);
	const before = await getQuote(db, 4, SALES);
	expect(await cancelQuote(db, { id: 4 }, SALES)).toEqual({ ok: true, id: 4 });
	expect(await getQuote(db, 4, SALES)).toEqual({ ...before, state: 'CANCELLED' });
	const timeline = await getQuoteTimeline(db, 4, SALES);
	expect(timeline?.map(({ action }) => action)).toEqual(['CANCELLED', 'EDITED', 'EDITED']);
	expect((await getQuoteTimeline(db, 3, SALES))?.map(({ action }) => action)).toEqual([
		'CANCELLED'
	]);
	expect((await getQuoteTimeline(db, 1, SALES))?.map(({ action }) => action)).toEqual([
		'EDITED',
		'CREATED'
	]);
});

test("a quote migrated by quotes' attributes migration and saved again unchanged records no change", async () => {
	const { db, database: stored } = createMemoryD1({ before: '0010_' });
	seedOldQuotes(stored);
	stored
		.prepare(
			`insert into quotes (public_token, client_id, event_date, valid_until, rental_days, client_attributes, quote_items, items_total, transport_cost, transported_by, quote_total, attributes, created_at, created_by, updated_at, updated_by) values ('oldquote000e', 1, '2026-12-12', '2027-01-31', 1, ?, ?, 25000, 5000, 'CLIENT', 27500, ?, 1786000000, 'ana', 1786100000, 'jefe')`
		)
		.run(
			QUOTE_CLIENT,
			QUOTE_LINES,
			'{"address_1":"Calle 10","observations":"Con montaje","discount_percent":10,"discount":2500}'
		);
	migrateInsideTransaction(
		stored,
		MIGRATION_FILES.find((each) => each.startsWith('0010_'))!
	);
	const form = {
		id: 5,
		client_id: 1,
		client_name: 'Carlos Ospina',
		event_date: '2026-12-12',
		valid_until: '2027-01-31',
		rental_days: 1,
		quote_items: [{ product_id: 1, qty: 10, unit_price: 2500 }],
		transport_cost: 5000,
		transported_by: 'CLIENT',
		address_1: 'Calle 10',
		observations: 'Con montaje',
		discount_percent: 10
	};
	const attributesBefore = stored.prepare('select attributes from quotes where id = 5').get();
	expect(await updateQuote(db, form, SALES)).toEqual({ ok: true, id: 5 });
	expect(stored.prepare('select attributes from quotes where id = 5').get()).toEqual(
		attributesBefore
	);
	const events = stored
		.prepare("select action from events where entity_type = 'QUOTE' and entity_id = 5")
		.all();
	expect(events).toEqual([]);
});
