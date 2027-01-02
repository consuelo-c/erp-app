import { isHttpError } from '@sveltejs/kit';
import type { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { Role } from '#lib/roles.ts';
import { ROLE_REFUSED, type Actor } from '../actor';
import { ADMIN, createFixture, MANAGER, TEST_PASSWORD, TEST_PEPPER } from '../db/fixture';
import { countStatements } from '../db/memory-d1';
import { editMovement, getMovement, recordMovement, recordOffset } from './cash';
import {
	getCashStatement,
	getLatestCuadre,
	getHandoverForm,
	getMovementCuadreCheck,
	getPersonWithTab,
	listHandoverPeople,
	listHandovers,
	listHoldingPeople,
	listPeopleWithTab,
	listReceivers,
	recordCount,
	recordHandover,
	type CashStatement
} from './cash-handovers';
import { createEmployee } from './employees';
import { createLogin, deactivateLogin, reassignLogin } from './logins';
import { recordReceivablePayment } from './receivables';
import { PAGE_SIZE } from '../query';

let db: D1Database;
let database: DatabaseSync;
let fixture: ReturnType<typeof createFixture>;
let driver: Actor;

beforeEach(async () => {
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime(new Date('2026-11-20T17:00:00Z'));
	fixture = createFixture();
	({ db, database } = fixture);
	driver = await fixture.employee({ roles: ['DRIVER'], full_name: 'Carlos Ospina' });
});

afterEach(() => {
	vi.useRealTimers();
});

async function onTheRoad(fields: Record<string, unknown> = {}): Promise<number> {
	const line = { product_id: await fixture.product(), qty: 1, unit_price: 5_000_000 };
	return fixture.order({ status: 'OUT_FOR_DELIVERY', order_items: [line], ...fields });
}

async function dianasOrder(fields: Record<string, unknown> = {}): Promise<number> {
	const client = await fixture.contact({ full_name: 'Diana Zuluaga' });
	return onTheRoad({ client_id: client, ...fields });
}

async function collect(actor: Actor, orderId: number, fields: Record<string, string> = {}) {
	const payment = {
		concept: 'INSTALLMENT',
		payment_method: 'CASH',
		amount: '680.000',
		movement_date: '2026-11-20',
		...fields
	};
	const result = await fixture.paymentAs(orderId, actor, payment);
	if (!result.ok) {
		throw new Error(JSON.stringify(result));
	}
	return result.id;
}

async function depositCollected(actor: Actor, fields: Record<string, string> = {}) {
	const orderId = await onTheRoad({ deposit_amount: 300000 });
	await collect(actor, orderId, { concept: 'SECURITY_DEPOSIT', amount: '300.000', ...fields });
	return orderId;
}

const theManager = () => fixture.employee({ roles: ['MANAGER'], full_name: 'Gloria Cárdenas' });

type HandoverRow = { person: Actor; amount: number; date: string; note?: string };

async function addHandover({ person, amount, date, note }: HandoverRow): Promise<void> {
	const input = {
		employee_id: String(person.employeeId),
		receiver_employee_id: String((await theManager()).employeeId),
		amount: String(amount),
		handover_date: date,
		note
	};
	expect(await recordHandover(db, input, MANAGER)).toMatchObject({ ok: true });
}

const statementOf = (person: Actor, reader: Actor = MANAGER) =>
	getCashStatement(db, { employee_id: String(person.employeeId) }, reader);

const tieneOf = async (person: Actor) => (await statementOf(person))?.closing;

async function statusOf(promise: Promise<unknown>): Promise<number | undefined> {
	try {
		await promise;
		return undefined;
	} catch (thrown) {
		return isHttpError(thrown) ? thrown.status : undefined;
	}
}

test('Tiene is every cash movement on the tab, deposits and refunds included, less what was handed over', async () => {
	await collect(driver, await onTheRoad());
	const deposit = await depositCollected(driver);
	await fixture.advanceTo(deposit, 'OUT_FOR_PICKUP');
	await collect(driver, deposit, { concept: 'DEPOSIT_REFUND', amount: '300.000' });
	await collect(driver, await depositCollected(driver));
	await addHandover({ person: driver, amount: 500000, date: '2026-11-20' });
	expect(await tieneOf(driver)).toBe(1160000);
});

test('transfers never count: that money is in the bank', async () => {
	await collect(driver, await onTheRoad(), { payment_method: 'TRANSFER' });
	await depositCollected(driver, { payment_method: 'TRANSFER' });
	expect(await tieneOf(driver)).toBe(0);
});

test("the manager's offset of the person's movement comes off their tab, not the manager's own", async () => {
	const collected = await collect(driver, await onTheRoad());
	const offset = { reverses_id: String(collected), payment_method: 'CASH' };
	await recordOffset(db, { ...offset, movement_date: '2026-11-20' }, MANAGER);
	expect(await tieneOf(driver)).toBe(0);
});

test("Depósitos por devolver: every order's cash deposit not yet given back, less refunds by any method, whoever holds it", async () => {
	const seller = await fixture.employee({ roles: ['SALES'] });
	const refundedByTransfer = await depositCollected(driver);
	await depositCollected(seller);
	await depositCollected(driver, { payment_method: 'TRANSFER' });
	const returned = await depositCollected(driver);
	await fixture.advanceTo(refundedByTransfer, 'OUT_FOR_PICKUP');
	await fixture.advanceTo(returned, 'OUT_FOR_PICKUP');
	await fixture.payment(refundedByTransfer, {
		concept: 'DEPOSIT_REFUND',
		amount: '100.000',
		payment_method: 'TRANSFER',
		bank_account: 'Bancolombia 123'
	});
	await collect(driver, returned, { concept: 'DEPOSIT_REFUND', amount: '300.000' });
	expect((await listHoldingPeople(db, MANAGER)).depositsToReturn).toBe(500000);
});

test('a person who never handed over nor had a cuadre opens at $0, and every line adds up to Tiene', async () => {
	await collect(driver, await onTheRoad(), { movement_date: '2026-11-02' });
	await collect(driver, await onTheRoad(), { amount: '20.000' });
	const statement = await statementOf(driver);
	expect(statement).toMatchObject({ anchor: null, opening: 0, closing: 700000 });
	expect(statement?.lines.map(({ kind, total }) => [kind, total])).toEqual([
		['ORDER_PAYMENTS', 700000],
		['DEPOSITS_RECEIVED', 0],
		['HANDOVERS_RECEIVED', 0],
		['DEPOSITS_RETURNED', 0],
		['EXPENSES', 0]
	]);
});

test('the page opens on the latest entrega given: quedó con what was left, then only what came after', async () => {
	await collect(driver, await onTheRoad(), { movement_date: '2026-11-02' });
	await addHandover({ person: driver, amount: 200000, date: '2026-11-03' });
	await addHandover({ person: driver, amount: 400000, date: '2026-11-05' });
	await collect(driver, await onTheRoad(), { amount: '50.000', movement_date: '2026-11-06' });
	const statement = await statementOf(driver);
	expect(statement).toMatchObject({
		anchor: { kind: 'HANDOVER', date: '2026-11-05', counterpart: 'Gloria Cárdenas' },
		opening: 80000,
		closing: 130000
	});
	const payments = statement?.lines.find(({ kind }) => 'ORDER_PAYMENTS' === kind);
	expect(payments).toMatchObject({ total: 50000, rows: [{ date: '2026-11-06', amount: 50000 }] });
});

test('after an entrega, rows dated after it or recorded after it are listed, a late back-dated one with its date', async () => {
	await collect(driver, await onTheRoad(), { movement_date: '2026-11-19' });
	await addHandover({ person: driver, amount: 680000, date: '2026-11-19' });
	await collect(driver, await onTheRoad(), { amount: '30.000', movement_date: '2026-11-19' });
	await collect(driver, await onTheRoad(), { amount: '10.000', movement_date: '2026-11-18' });
	const statement = await statementOf(driver);
	expect(statement).toMatchObject({ opening: 0, closing: 40000 });
	expect(statement?.lines[0].rows.map(({ amount, date }) => [amount, date])).toEqual([
		[10000, '2026-11-18'],
		[30000, '2026-11-19']
	]);
});

const totalsOf = (statement: CashStatement | null) =>
	Object.fromEntries(statement?.lines.map(({ kind, total }) => [kind, total]) ?? []);

async function standalone(fields: Record<string, string>) {
	const movement = {
		direction: 'OUT',
		payment_method: 'CASH',
		movement_date: '2026-11-20',
		paid_by_employee_id: String(driver.employeeId),
		...fields
	};
	expect(await recordMovement(db, movement, MANAGER)).toMatchObject({ ok: true });
}

test('each line groups its concepts and equals its rows; rows read in full', async () => {
	const orderId = await dianasOrder({ deposit_amount: 300000 });
	await collect(driver, orderId, { amount: '100.000' });
	await collect(driver, orderId, { concept: 'SECURITY_DEPOSIT', amount: '300.000' });
	await fixture.advanceTo(orderId, 'OUT_FOR_PICKUP');
	await collect(driver, orderId, { concept: 'DEPOSIT_REFUND', amount: '300.000' });
	await standalone({
		concept: 'SUPPLIES_EXPENSE',
		description: 'Compra de jabón',
		payee: 'Almacén Éxito Laureles',
		amount: '15.000'
	});
	const statement = await statementOf(driver);
	expect(totalsOf(statement)).toEqual({
		ORDER_PAYMENTS: 100000,
		DEPOSITS_RECEIVED: 300000,
		HANDOVERS_RECEIVED: 0,
		DEPOSITS_RETURNED: -300000,
		EXPENSES: -15000
	});
	expect(statement).toMatchObject({ opening: 0, closing: 85000 });
	expect(statement?.lines.flatMap(({ rows }) => rows.map(({ text }) => text))).toEqual([
		`Pago del pedido #${orderId} – Diana Zuluaga`,
		`Depósito del pedido #${orderId} – Diana Zuluaga`,
		`Devolución del depósito #${orderId} – Diana Zuluaga`,
		'Insumos: Compra de jabón'
	]);
});

test('an entrega received is a row «Entrega de» its giver, under «Recibido de empleados»', async () => {
	const seller = await fixture.employee({ roles: ['SALES'] });
	await collect(driver, await onTheRoad());
	const fromDriver = {
		employee_id: String(driver.employeeId),
		amount: '50.000',
		handover_date: '2026-11-20'
	};
	expect(await recordHandover(db, fromDriver, seller)).toMatchObject({ ok: true });
	const line = (await statementOf(seller))?.lines.find(({ kind }) => 'HANDOVERS_RECEIVED' === kind);
	expect(line).toEqual({
		kind: 'HANDOVERS_RECEIVED',
		total: 50000,
		isOutgoing: false,
		rows: [
			{
				key: 'HANDOVER:1',
				date: '2026-11-20',
				text: 'Entrega de Carlos Ospina',
				amount: 50000,
				isCorrection: false
			}
		]
	});
});

test('«Otros ingresos» shows only when it has rows', async () => {
	await collect(driver, await onTheRoad());
	const kinds = (await statementOf(driver))?.lines.map(({ kind }) => kind);
	expect(kinds).not.toContain('OTHER_INCOME');
});

test("a cuenta de cobro's payment taken in cash is one «Pago del pedido» row per order, on its taker's tab", async () => {
	const sales = await fixture.employee({ roles: ['SALES'] });
	const client = await fixture.contact({ full_name: 'Diana Zuluaga' });
	const line = async () => [{ product_id: await fixture.product(), qty: 1, unit_price: 300_000 }];
	const first = await fixture.order({ client_id: client, order_items: await line() });
	const second = await fixture.order({ client_id: client, order_items: await line() });
	const receivableId = await fixture.receivable([first, second]);
	const payment = {
		id: String(receivableId),
		payment_method: 'CASH',
		amount: '600.000',
		movement_date: '2026-11-20'
	};
	expect(await recordReceivablePayment(db, payment, sales)).toMatchObject({ ok: true });
	const statement = await statementOf(sales, sales);
	expect(statement?.closing).toBe(600000);
	expect(statement?.lines[0].rows.map(({ text }) => text)).toEqual([
		`Pago del pedido #${first} – Diana Zuluaga`,
		`Pago del pedido #${second} – Diana Zuluaga`
	]);
});

test('a correction is a row of its own, marked', async () => {
	const collected = await collect(driver, await onTheRoad());
	const offset = { reverses_id: String(collected), payment_method: 'CASH' };
	await recordOffset(db, { ...offset, movement_date: '2026-11-20' }, MANAGER);
	const rows = (await statementOf(driver))?.lines[0].rows;
	expect(rows?.map(({ amount, isCorrection }) => [amount, isCorrection])).toEqual([
		[680000, false],
		[-680000, true]
	]);
});

test('a non-manager reads only their own tab; the manager reads anyone who has one', async () => {
	const seller = await fixture.employee({ roles: ['SALES'] });
	expect(await statementOf(seller, driver)).toBeNull();
	expect(await statusOf(statementOf(seller, seller))).toBeUndefined();
	expect(await statusOf(statementOf(seller, MANAGER))).toBeUndefined();
	expect(await statusOf(getCashStatement(db, { employee_id: seller.employeeId }, null))).toBe(401);
});

test('the page allows «Registrar entrega» to the drawer and Sales, «Cuadrar» and the report only to the drawer', async () => {
	const seller = await fixture.employee({ roles: ['SALES'] });
	expect(await statementOf(driver, driver)).toMatchObject({
		allows: { record: ROLE_REFUSED, count: ROLE_REFUSED, history: ROLE_REFUSED },
		isOwn: true
	});
	expect(await statementOf(seller, seller)).toMatchObject({
		allows: { record: null, count: ROLE_REFUSED, history: ROLE_REFUSED },
		isOwn: true
	});
	expect(await statementOf(driver, MANAGER)).toMatchObject({
		allows: { record: null, count: null, history: null },
		isOwn: false
	});
});

test('managers and admins have no tab, nor does the warehouse, which takes no cash', async () => {
	const manager = await fixture.employee({ roles: ['MANAGER'] });
	const boss = await fixture.employee({ roles: ['SALES', 'MANAGER'] });
	const warehouse = await fixture.employee({ roles: ['WAREHOUSE'] });
	expect(await statementOf(manager, manager)).toBeNull();
	expect(await statementOf(boss, boss)).toBeNull();
	expect(await statusOf(statementOf(warehouse, warehouse))).toBe(403);
	expect(await getCashStatement(db, { employee_id: 999 }, manager)).toBeNull();
	expect(await getCashStatement(db, { employee_id: 'carlos' }, manager)).toBeNull();
});

async function loginWithoutEmployee(username: string, roles: Role[]): Promise<void> {
	const login = { username, roles, employee_id: '', password: TEST_PASSWORD };
	const result = await createLogin({ db, pepper: TEST_PEPPER }, login, ADMIN);
	if (!result.ok) {
		throw new Error(result.message);
	}
}

async function deactivate({ username }: Actor): Promise<void> {
	const login = database.prepare('select id from users where username = ?').get(username);
	const result = await deactivateLogin(db, { id: String(login?.id) }, ADMIN);
	if (!result.ok) {
		throw new Error(result.message);
	}
}

test('the people with a tab are the employees whose login takes cash and is not the drawer, by name; a deactivated one only while they hold cash; a login with no employee has none', async () => {
	const seller = await fixture.employee({ roles: ['SALES'], full_name: 'Ana Restrepo' });
	await fixture.employee({ roles: ['WAREHOUSE'] });
	await fixture.employee({ roles: ['SALES', 'MANAGER'] });
	await fixture.employee({ roles: ['ADMIN', 'DRIVER'] });
	await deactivate(await fixture.employee({ roles: ['DRIVER'] }));
	await loginWithoutEmployee('ayudante', ['WAREHOUSE', 'DRIVER']);
	const leaving = await fixture.employee({ roles: ['DRIVER'], full_name: 'Wilson Mejía' });
	await collect(leaving, await onTheRoad());
	await deactivate(leaving);
	expect(await listPeopleWithTab(db, MANAGER)).toEqual([
		{ employeeId: seller.employeeId, name: 'Ana Restrepo', balance: 0 },
		{ employeeId: driver.employeeId, name: 'Carlos Ospina', balance: 0 },
		{ employeeId: leaving.employeeId, name: 'Wilson Mejía', balance: 680000 }
	]);
	expect(await statusOf(listPeopleWithTab(db, driver))).toBe(403);
});

test("one person's tab opens by employee id; the drawer's and an unreadable id don't", async () => {
	const manager = await theManager();
	expect(await getPersonWithTab(db, String(driver.employeeId), MANAGER)).toEqual({
		employeeId: driver.employeeId,
		name: 'Carlos Ospina',
		balance: 0
	});
	expect(await getPersonWithTab(db, String(manager.employeeId), MANAGER)).toBeNull();
	expect(await getPersonWithTab(db, 'carlos', MANAGER)).toBeNull();
});

test('a login reassigned to a new hire starts them on an empty envelope; the old employee keeps what they hold', async () => {
	await collect(driver, await onTheRoad());
	await depositCollected(driver);
	const hire = {
		full_name: 'Wilson Mejía',
		phone: '3019990001',
		document_id: '29999001',
		monthly_salary: '1.750.905',
		position: 'Conductor',
		start: '2024-01-01'
	};
	const hired = await createEmployee(db, hire, MANAGER);
	if (!hired.ok) {
		throw new Error(hired.message);
	}
	const login = database.prepare('select id from users where username = ?').get(driver.username);
	const reassigned = {
		id: String(login?.id),
		employee_id: String(hired.id),
		password: TEST_PASSWORD
	};
	expect(await reassignLogin({ db, pepper: TEST_PEPPER }, reassigned, ADMIN)).toMatchObject({
		ok: true
	});
	expect(await listPeopleWithTab(db, MANAGER)).toEqual([
		{ employeeId: driver.employeeId, name: 'Carlos Ospina', balance: 980000 },
		{ employeeId: hired.id, name: 'Wilson Mejía', balance: 0 }
	]);
});

test('a recorded entrega moves the amount from the giver to the receiver; a shortfall stays with the giver', async () => {
	const seller = await fixture.employee({ roles: ['SALES'] });
	await collect(driver, await onTheRoad());
	const result = await recordHandover(
		db,
		{
			employee_id: String(driver.employeeId),
			amount: '600.000',
			handover_date: '2026-11-20',
			note: 'Faltaron'
		},
		seller
	);
	expect(result).toMatchObject({ ok: true });
	expect(await tieneOf(driver)).toBe(80000);
	expect(await tieneOf(seller)).toBe(600000);
});

test('the drawer, or a Sales rep receiving their own, records an entrega; the drawer names the receiver, itself by default when on payroll', async () => {
	const seller = await fixture.employee({ roles: ['SALES'] });
	const manager = await theManager();
	await collect(driver, await onTheRoad());
	const handover = {
		employee_id: String(driver.employeeId),
		amount: '100.000',
		handover_date: '2026-11-20'
	};
	expect(await statusOf(recordHandover(db, handover, driver))).toBe(403);
	expect(await statusOf(recordHandover(db, handover, null))).toBe(401);
	expect(await recordHandover(db, handover, ADMIN)).toMatchObject({
		ok: false,
		errors: { receiver_employee_id: 'Escoge quién recibió' }
	});
	expect(await recordHandover(db, handover, manager)).toMatchObject({ ok: true });
	const onBehalf = { ...handover, receiver_employee_id: String(seller.employeeId) };
	expect(await recordHandover(db, onBehalf, ADMIN)).toMatchObject({ ok: true });
	const ownReceiver = { ...handover, receiver_employee_id: String(manager.employeeId) };
	expect(await recordHandover(db, ownReceiver, seller)).toMatchObject({ ok: true });
	expect(await tieneOf(driver)).toBe(380000);
	expect(await tieneOf(seller)).toBe(200000);
	expect(
		await recordHandover(db, { ...handover, employee_id: String(manager.employeeId) }, ADMIN)
	).toMatchObject({
		ok: false,
		errors: { employee_id: 'Esa persona no tiene efectivo por entregar' }
	});
});

test('refused: an entrega of $0, a driver receiving, giving to oneself, an entrega over Tiene saves', async () => {
	const seller = await fixture.employee({ roles: ['SALES'] });
	const otherDriver = await fixture.employee({ roles: ['DRIVER'] });
	await collect(driver, await onTheRoad());
	await depositCollected(driver);
	const handover = (fields: Record<string, string>) => ({
		employee_id: String(driver.employeeId),
		receiver_employee_id: String(seller.employeeId),
		amount: '100.000',
		handover_date: '2026-11-20',
		...fields
	});
	expect(await recordHandover(db, handover({ amount: '0' }), MANAGER)).toMatchObject({
		ok: false,
		errors: { amount: 'Escribe el valor recibido' }
	});
	expect(
		await recordHandover(
			db,
			handover({ receiver_employee_id: String(otherDriver.employeeId) }),
			MANAGER
		)
	).toMatchObject({
		ok: false,
		message: 'Un conductor no recibe entregas: escoge un vendedor, el Gerente o el Administrador'
	});
	expect(
		await recordHandover(db, handover({ employee_id: String(seller.employeeId) }), seller)
	).toMatchObject({ ok: false, message: 'Quien recibe no puede ser quien entregó' });
	expect(await recordHandover(db, handover({ amount: '980.001' }), MANAGER)).toMatchObject({
		ok: true
	});
});

test('«De» lists the drivers and Sales reps holding cash, the receiver aside, with Tiene; the form carries Depósitos por devolver', async () => {
	const seller = await fixture.employee({ roles: ['SALES'], full_name: 'Ana Restrepo' });
	const otherSeller = await fixture.employee({ roles: ['SALES'], full_name: 'Beatriz Gómez' });
	await fixture.employee({ roles: ['DRIVER'], full_name: 'Diego Arango' });
	await depositCollected(driver);
	await collect(seller, await onTheRoad());
	await collect(otherSeller, await onTheRoad());
	const sellersForm = await getHandoverForm(db, { employee_id: String(driver.employeeId) }, seller);
	expect(sellersForm).toMatchObject({
		givers: [
			{ employeeId: otherSeller.employeeId, name: 'Beatriz Gómez', balance: 680000 },
			{ employeeId: driver.employeeId, name: 'Carlos Ospina', balance: 300000 }
		],
		giver: { employeeId: driver.employeeId, balance: 300000 },
		receivers: null
	});
	const managersForm = await getHandoverForm(db, {}, MANAGER);
	expect(managersForm.givers.map(({ name }) => name)).toEqual([
		'Ana Restrepo',
		'Beatriz Gómez',
		'Carlos Ospina'
	]);
	expect(managersForm.giver?.name).toBe('Ana Restrepo');
	expect(await statusOf(getHandoverForm(db, {}, driver))).toBe(403);
});

test('`back` follows the giver asked for, stays when none is, and is dropped when unreadable', async () => {
	const seller = await fixture.employee({ roles: ['SALES'], full_name: 'Ana Restrepo' });
	await collect(driver, await onTheRoad());
	await collect(seller, await onTheRoad());
	const back = async (input: Record<string, unknown>, actor: Actor = MANAGER) =>
		(await getHandoverForm(db, input, actor)).back;
	expect(await back({})).toBeNull();
	expect(await back({ back: 'https://evil.test' })).toBeNull();
	expect(await back({ back: String(driver.employeeId) })).toBe(driver.employeeId);
	expect(
		await back({ employee_id: String(seller.employeeId), back: String(driver.employeeId) })
	).toBe(seller.employeeId);
	expect(await back({ employee_id: String(seller.employeeId) })).toBeNull();
	expect(await back({ back: String(seller.employeeId) }, seller)).toBe(seller.employeeId);
});

test('«A» offers the Sales reps, the manager and the admin on payroll, by name, saying which is the drawer; never a driver', async () => {
	const seller = await fixture.employee({ roles: ['SALES'], full_name: 'Ana Restrepo' });
	const manager = await theManager();
	await fixture.employee({ roles: ['SALES', 'DRIVER'] });
	await fixture.employee({ roles: ['WAREHOUSE'] });
	await deactivate(await fixture.employee({ roles: ['SALES'] }));
	expect(await listReceivers(db, MANAGER)).toEqual([
		{ employeeId: seller.employeeId, name: 'Ana Restrepo' },
		{ employeeId: manager.employeeId, name: 'Gloria Cárdenas' }
	]);
	expect(await statusOf(listReceivers(db, seller))).toBe(403);
});

test('a manager gets «A» starting on themselves when on payroll', async () => {
	const manager = await theManager();
	await collect(driver, await onTheRoad());
	expect(await getHandoverForm(db, {}, manager)).toMatchObject({
		defaultReceiver: manager.employeeId
	});
	expect(await getHandoverForm(db, {}, MANAGER)).toMatchObject({ defaultReceiver: null });
});

test('with nobody holding cash, the form has no giver', async () => {
	expect(await getHandoverForm(db, {}, MANAGER)).toMatchObject({ givers: [], giver: null });
});

const count = (person: Actor, counted: string, note?: string) =>
	recordCount(db, { employee_id: String(person.employeeId), counted, note }, MANAGER);

test('a cuadre writes the difference on the tab and the page then opens on it, quedó con the counted cash', async () => {
	await collect(driver, await onTheRoad());
	expect(await count(driver, '650.000', 'Faltaron $30.000')).toMatchObject({ ok: true });
	expect(await statementOf(driver)).toMatchObject({
		anchor: { kind: 'COUNT', date: '2026-11-20' },
		opening: 650000,
		closing: 650000
	});
	await collect(driver, await onTheRoad(), { amount: '10.000' });
	expect(await count(driver, '700.000')).toMatchObject({ ok: true });
	expect(await statementOf(driver)).toMatchObject({ opening: 700000, closing: 700000 });
	const book = database
		.prepare("select concept, amount, attributes from cash_movements where concept like 'OTHER_%'")
		.all();
	expect(book.map(({ concept, amount }) => [concept, amount])).toEqual([
		['OTHER_EXPENSE', -30000],
		['OTHER_INCOME', 40000]
	]);
});

test('after a cuadre, a payment recorded later but dated before it is already counted: it is not in Tiene', async () => {
	await collect(driver, await onTheRoad());
	await count(driver, '680.000');
	await collect(driver, await onTheRoad(), { amount: '10.000', movement_date: '2026-11-19' });
	const statement = await statementOf(driver);
	expect(statement).toMatchObject({ opening: 680000, closing: 680000 });
	expect(statement?.lines.flatMap((line) => line.rows)).toEqual([]);
});

test('after a cuadre, Tiene adds what is dated after it, or on its date and recorded after it', async () => {
	vi.setSystemTime(new Date('2026-11-19T17:00:00Z'));
	await collect(driver, await onTheRoad(), { movement_date: '2026-11-19' });
	await count(driver, '680.000');
	await collect(driver, await onTheRoad(), { amount: '10.000', movement_date: '2026-11-19' });
	vi.setSystemTime(new Date('2026-11-20T17:00:00Z'));
	await collect(driver, await onTheRoad(), { amount: '20.000', movement_date: '2026-11-20' });
	await collect(driver, await onTheRoad(), { amount: '40.000', movement_date: '2026-11-18' });
	const statement = await statementOf(driver);
	expect(statement).toMatchObject({ opening: 680000, closing: 710000 });
	expect(statement?.lines[0]?.rows.map((row) => row.amount)).toEqual([10000, 20000]);
	expect(await listPeopleWithTab(db, MANAGER)).toMatchObject([{ balance: 710000 }]);
});

test('a payment dated before the latest entrega but after the cuadre still enters Tiene, listed with its date', async () => {
	vi.setSystemTime(new Date('2026-11-12T17:00:00Z'));
	await collect(driver, await onTheRoad(), { movement_date: '2026-11-10' });
	await count(driver, '680.000');
	vi.setSystemTime(new Date('2026-11-20T17:00:00Z'));
	await addHandover({ person: driver, amount: 100000, date: '2026-11-18' });
	await collect(driver, await onTheRoad(), { amount: '10.000', movement_date: '2026-11-15' });
	await collect(driver, await onTheRoad(), { amount: '30.000', movement_date: '2026-11-20' });
	const statement = await statementOf(driver);
	expect(statement).toMatchObject({
		anchor: { kind: 'HANDOVER' },
		opening: 580000,
		closing: 620000
	});
	const rows = statement?.lines.flatMap((line) => line.rows);
	expect(rows?.map(({ amount, date }) => [amount, date])).toEqual([
		[10000, '2026-11-15'],
		[30000, '2026-11-20']
	]);
});

test('a person whose only cash was counted already holds nothing new: a late back-dated payment makes no envelope', async () => {
	await collect(driver, await onTheRoad());
	await count(driver, '0');
	await collect(driver, await onTheRoad(), { amount: '10.000', movement_date: '2026-11-19' });
	expect(await tieneOf(driver)).toBe(0);
	expect((await listHoldingPeople(db, MANAGER)).people).toEqual([]);
});

test('a new cuadre compares the count with the same Tiene, and stored differences stay', async () => {
	await collect(driver, await onTheRoad());
	await count(driver, '650.000');
	await collect(driver, await onTheRoad(), { amount: '10.000', movement_date: '2026-11-19' });
	await count(driver, '650.000');
	const book = database
		.prepare('select concept, amount from cash_movements where concept like ?')
		.all('OTHER_%');
	expect(book).toEqual([{ concept: 'OTHER_EXPENSE', amount: -30000 }]);
});

test('back-dated cash still counts in the order and in Caja', async () => {
	const orderId = await onTheRoad();
	await collect(driver, orderId);
	await count(driver, '680.000');
	await collect(driver, orderId, { amount: '10.000', movement_date: '2026-11-19' });
	const row = database
		.prepare(
			"select sum(amount) as total from cash_movements where entity_id = ? and concept = 'INSTALLMENT'"
		)
		.get(orderId);
	expect(row).toEqual({ total: 690000 });
});

test('a cuadre with no difference writes no movement, only the marker', async () => {
	await collect(driver, await onTheRoad());
	expect(await count(driver, '680.000')).toMatchObject({ ok: true });
	expect(database.prepare('select count(*) as count from cash_movements').get()).toEqual({
		count: 1
	});
	expect(await statementOf(driver)).toMatchObject({
		anchor: { kind: 'COUNT' },
		opening: 680000
	});
});

test('a cuadre is neither an entrega given nor received: not in the report, nor the last entrega, nor Tiene', async () => {
	await collect(driver, await onTheRoad());
	await addHandover({ person: driver, amount: 100000, date: '2026-11-18' });
	await count(driver, '580.000');
	expect(await tieneOf(driver)).toBe(580000);
	expect((await listHandovers(db, {}, MANAGER)).handovers).toHaveLength(1);
	expect((await listHoldingPeople(db, MANAGER)).people).toEqual([
		{
			employeeId: driver.employeeId,
			name: 'Carlos Ospina',
			balance: 580000,
			lastHandoverDate: '2026-11-18'
		}
	]);
});

test('only the drawer records a cuadre, of someone with a tab, with a counted amount', async () => {
	const seller = await fixture.employee({ roles: ['SALES'] });
	const manager = await theManager();
	const input = { employee_id: String(driver.employeeId), counted: '0' };
	expect(await statusOf(recordCount(db, input, seller))).toBe(403);
	expect(await statusOf(recordCount(db, input, driver))).toBe(403);
	expect(await recordCount(db, input, ADMIN)).toMatchObject({ ok: true });
	expect(
		await recordCount(db, { ...input, employee_id: String(manager.employeeId) }, MANAGER)
	).toMatchObject({ ok: false, message: 'Esa persona no tiene efectivo por entregar' });
	expect(await recordCount(db, { ...input, counted: '' }, MANAGER)).toMatchObject({
		ok: false,
		errors: { counted: 'Escribe el efectivo contado' }
	});
});

test('the summary lists those holding cash now, by name, with their last entrega, those at zero hidden', async () => {
	const seller = await fixture.employee({ roles: ['SALES'], full_name: 'Ana Restrepo' });
	await fixture.employee({ roles: ['DRIVER'], full_name: 'Diego Arango' });
	await depositCollected(seller);
	await collect(driver, await onTheRoad(), { movement_date: '2026-11-01' });
	await addHandover({ person: driver, amount: 80000, date: '2026-11-02' });
	expect(await listHoldingPeople(db, MANAGER)).toEqual({
		depositsToReturn: 300000,
		people: [
			{
				employeeId: seller.employeeId,
				name: 'Ana Restrepo',
				balance: 300000,
				lastHandoverDate: null
			},
			{
				employeeId: driver.employeeId,
				name: 'Carlos Ospina',
				balance: 600000,
				lastHandoverDate: '2026-11-02'
			}
		],
		allows: { record: null, count: null }
	});
});

test('a driver or Sales rep reads only their own row on the summary, even at $0; the warehouse none', async () => {
	const seller = await fixture.employee({ roles: ['SALES'], full_name: 'Ana Restrepo' });
	const warehouse = await fixture.employee({ roles: ['WAREHOUSE'] });
	await depositCollected(seller);
	expect(await listHoldingPeople(db, driver)).toMatchObject({
		people: [{ employeeId: driver.employeeId, balance: 0 }],
		allows: { record: ROLE_REFUSED }
	});
	expect(await listHoldingPeople(db, seller)).toMatchObject({
		people: [{ employeeId: seller.employeeId, balance: 300000 }],
		allows: { record: null, count: ROLE_REFUSED }
	});
	expect(await statusOf(listHoldingPeople(db, warehouse))).toBe(403);
});

test("the entregas list's «Persona» names every giver and receiver once", async () => {
	const seller = await fixture.employee({ roles: ['SALES'], full_name: 'Ana Restrepo' });
	const manager = await theManager();
	expect(await listHandoverPeople(db, MANAGER)).toEqual([
		{ employeeId: seller.employeeId, name: 'Ana Restrepo' },
		{ employeeId: driver.employeeId, name: 'Carlos Ospina' },
		{ employeeId: manager.employeeId, name: 'Gloria Cárdenas' }
	]);
});

const entregasOf = async (input: Record<string, unknown> = {}) => listHandovers(db, input, MANAGER);

test('the entregas list starts on the current Monday–Sunday week, newest first, with who gave and who received', async () => {
	await collect(driver, await onTheRoad(), { movement_date: '2026-11-01' });
	for (const date of ['2026-11-15', '2026-11-16', '2026-11-22', '2026-11-23']) {
		await addHandover({ person: driver, amount: 10000, date, note: `El ${date}` });
	}
	const list = await entregasOf();
	expect(list.filters).toMatchObject({ from: '2026-11-16', to: '2026-11-22', page: 1 });
	expect(list.handovers).toEqual([
		{
			id: 3,
			handoverDate: '2026-11-22',
			giver: 'Carlos Ospina',
			giverId: driver.employeeId,
			receiver: 'Gloria Cárdenas',
			receiverId: expect.any(Number),
			amount: 10000,
			depositsAmount: 0,
			orderIds: [],
			note: 'El 2026-11-22'
		},
		expect.objectContaining({ id: 2, handoverDate: '2026-11-16' })
	]);
	expect(await statusOf(listHandovers(db, {}, driver))).toBe(403);
	expect(await statusOf(listHandovers(db, {}, await fixture.employee({ roles: ['SALES'] })))).toBe(
		403
	);
});

test('Persona matches the giver or the receiver; Desde and Hasta narrow the range', async () => {
	const seller = await fixture.employee({ roles: ['SALES'], full_name: 'Ana Restrepo' });
	const other = await fixture.employee({ roles: ['DRIVER'], full_name: 'Diego Arango' });
	await collect(driver, await onTheRoad(), { movement_date: '2026-11-01' });
	await collect(other, await onTheRoad(), { movement_date: '2026-11-01' });
	await addHandover({ person: other, amount: 10000, date: '2026-11-17' });
	const received = { employee_id: String(driver.employeeId), amount: '20.000' };
	await recordHandover(db, { ...received, handover_date: '2026-11-18' }, seller);
	await addHandover({ person: seller, amount: 20000, date: '2026-11-19' });
	await addHandover({ person: driver, amount: 30000, date: '2026-11-10' });
	const ids = async (input: Record<string, unknown>) =>
		(await entregasOf(input)).handovers.map(({ id }) => id);
	expect(await ids({ person: String(seller.employeeId) })).toEqual([3, 2]);
	expect(await ids({ person: String(driver.employeeId) })).toEqual([2]);
	expect(await ids({ person: String(driver.employeeId), from: '2026-11-01' })).toEqual([2, 4]);
	expect(await ids({ from: '2026-11-17', to: '2026-11-18' })).toEqual([2, 1]);
	expect(await ids({ person: 'nadie', from: 'ayer' })).toEqual([3, 2, 1]);
});

test('the list is paged; its totals add up every match, not just the page', async () => {
	await collect(driver, await onTheRoad(), { movement_date: '2026-11-01' });
	for (let day = 0; day < PAGE_SIZE + 2; day++) {
		await addHandover({ person: driver, amount: 10000, date: '2026-11-17' });
	}
	await addHandover({ person: driver, amount: 50000, date: '2026-11-10' });
	const first = await entregasOf();
	expect(first.handovers).toHaveLength(PAGE_SIZE);
	expect(first).toMatchObject({
		count: PAGE_SIZE + 2,
		pageCount: 2,
		totals: { amount: (PAGE_SIZE + 2) * 10000, depositsAmount: 0, total: (PAGE_SIZE + 2) * 10000 }
	});
	const last = await entregasOf({ page: '9' });
	expect(last.filters.page).toBe(2);
	expect(last.handovers.map(({ id }) => id)).toEqual([2, 1]);
	expect(last.totals).toEqual(first.totals);
});

const editOf = (id: number, fields: Record<string, string>) =>
	editMovement(
		db,
		{
			id: String(id),
			payment_method: 'CASH',
			amount: '680.000',
			movement_date: '2026-11-19',
			reason: 'Error de digitación',
			...fields
		},
		MANAGER
	);

const HANDED_OVER = /^Ya pasó por una entrega o un cuadre/;

test('behind an entrega, a movement on the tab takes only text edits; «Tiene» stays as handed over', async () => {
	const collected = await collect(driver, await onTheRoad(), { movement_date: '2026-11-19' });
	await addHandover({ person: driver, amount: 680000, date: '2026-11-19' });
	for (const [field, value] of [
		['amount', '68.000'],
		['movement_date', '2026-11-18'],
		['payment_method', 'TRANSFER']
	]) {
		expect(await editOf(collected, { [field]: value })).toMatchObject({
			ok: false,
			errors: { [field]: expect.stringMatching(HANDED_OVER) }
		});
	}
	expect((await getMovement(db, collected, MANAGER))?.lockedFields).toEqual({
		movement_date: expect.stringMatching(HANDED_OVER),
		payment_method: expect.stringMatching(HANDED_OVER),
		amount: expect.stringMatching(HANDED_OVER)
	});
	const named = { id: String(collected), payee: 'Diana Zuluaga', reason: 'Nombre' };
	expect(await editMovement(db, named, MANAGER)).toEqual({ ok: true, id: collected });
	expect(await tieneOf(driver)).toBe(0);
});

test('a movement after the entrega takes a new amount, «Tiene» following it, but no date on or before the entrega', async () => {
	const earlier = await collect(driver, await onTheRoad(), { movement_date: '2026-11-18' });
	await addHandover({ person: driver, amount: 680000, date: '2026-11-18' });
	const later = await collect(driver, await onTheRoad(), { movement_date: '2026-11-19' });
	expect(earlier).toBeLessThan(later);
	expect(await tieneOf(driver)).toBe(680000);
	expect(await editOf(later, { amount: '68.000' })).toEqual({ ok: true, id: later });
	expect(await tieneOf(driver)).toBe(68000);
	expect(await editOf(later, { amount: '68.000', movement_date: '2026-11-18' })).toMatchObject({
		ok: false,
		errors: { movement_date: expect.stringMatching(HANDED_OVER) }
	});
	expect(await editOf(later, { amount: '68.000', movement_date: '2026-11-20' })).toEqual({
		ok: true,
		id: later
	});
});

test('a method change moving a movement onto or off the tab is checked on both sides of the entrega', async () => {
	const transfer = { payment_method: 'TRANSFER', movement_date: '2026-11-18' };
	const banked = await collect(driver, await onTheRoad(), transfer);
	const cash = await collect(driver, await onTheRoad(), { movement_date: '2026-11-18' });
	await addHandover({ person: driver, amount: 680000, date: '2026-11-18' });
	expect(await editOf(banked, { ...transfer, amount: '68.000' })).toMatchObject({ ok: true });
	expect(await editOf(banked, { amount: '68.000', movement_date: '2026-11-18' })).toMatchObject({
		ok: false,
		errors: { payment_method: expect.stringMatching(HANDED_OVER) }
	});
	const onto = { amount: '68.000', movement_date: '2026-11-20' };
	expect(await editOf(banked, onto)).toMatchObject({
		ok: false,
		errors: { payment_method: expect.stringMatching(HANDED_OVER) }
	});
	expect(
		await editOf(cash, { movement_date: '2026-11-18', payment_method: 'TRANSFER' })
	).toMatchObject({
		ok: false,
		errors: { payment_method: expect.stringMatching(HANDED_OVER) }
	});
	const later = await collect(driver, await onTheRoad(), { movement_date: '2026-11-20' });
	expect(await tieneOf(driver)).toBe(680000);
	const offTab = { movement_date: '2026-11-20', payment_method: 'TRANSFER' };
	expect(await editOf(later, offTab)).toEqual({ ok: true, id: later });
	expect(await tieneOf(driver)).toBe(0);
	expect(await editOf(later, { movement_date: '2026-11-20' })).toEqual({ ok: true, id: later });
	expect(await tieneOf(driver)).toBe(680000);
});

test('a cuadre closes the tab to edits as an entrega does', async () => {
	const collected = await collect(driver, await onTheRoad());
	await count(driver, '680.000');
	expect(await editOf(collected, { amount: '68.000', movement_date: '2026-11-20' })).toMatchObject({
		ok: false,
		errors: { amount: expect.stringMatching(HANDED_OVER) }
	});
	expect(await tieneOf(driver)).toBe(680000);
});

async function addHolders(): Promise<void> {
	for (const name of ['Ana Restrepo', 'Diego Arango']) {
		const holder = await fixture.employee({ roles: ['SALES'], full_name: name });
		await depositCollected(holder);
		await addHandover({ person: holder, amount: 10000, date: '2026-11-19' });
	}
}

test('the summary reads in as many statements for one holder as for three', async () => {
	await collect(driver, await onTheRoad());
	await addHandover({ person: driver, amount: 80000, date: '2026-11-18' });
	const read = () => listHoldingPeople(db, MANAGER);
	const forOne = await countStatements(db, read);
	await addHolders();
	expect((await read()).people).toHaveLength(3);
	expect(await countStatements(db, read)).toBe(forOne);
});

test('the people with a tab read in as many statements for one as for three', async () => {
	await collect(driver, await onTheRoad());
	const read = () => listPeopleWithTab(db, MANAGER);
	const forOne = await countStatements(db, read);
	await addHolders();
	expect(await read()).toHaveLength(3);
	expect(await countStatements(db, read)).toBe(forOne);
});

test('a person with no cuadre has no latest cuadre; the latest cuadre is the line, with its recorded order and name', async () => {
	expect(await getLatestCuadre(db, driver.employeeId!)).toBeNull();
	await collect(driver, await onTheRoad());
	await count(driver, '600.000');
	vi.setSystemTime(new Date('2026-11-22T17:00:00Z'));
	await count(driver, '600.000');
	const line = await getLatestCuadre(db, driver.employeeId!);
	expect(line).toEqual({
		name: 'Carlos Ospina',
		date: '2026-11-22',
		sequence: expect.any(Number)
	});
	const lastEvent = database
		.prepare(
			"select max(id) as id from events where entity_type = 'CASH_HANDOVER' and action = 'CREATED'"
		)
		.get() as { id: number };
	expect(line?.sequence).toBe(lastEvent.id);
});

test('the entrega form carries the latest cuadre of the giver and of each receiver, only those with a cuadre', async () => {
	await collect(driver, await onTheRoad());
	expect((await getHandoverForm(db, {}, MANAGER)).latestCuadres).toEqual({});
	await count(driver, '680.000');
	const form = await getHandoverForm(db, {}, MANAGER);
	expect(Object.keys(form.latestCuadres)).toEqual([String(driver.employeeId)]);
	expect(form.latestCuadres[driver.employeeId!]).toMatchObject({ name: 'Carlos Ospina' });
});

test('a seller giving to themselves-as-receiver sees their own line, as the receiver is the actor', async () => {
	const seller = await fixture.employee({ roles: ['SALES'], full_name: 'Ana Restrepo' });
	await collect(driver, await onTheRoad());
	await collect(seller, await onTheRoad());
	await count(seller, '680.000');
	const form = await getHandoverForm(db, { employee_id: String(driver.employeeId) }, seller);
	expect(form.latestCuadres[seller.employeeId!]).toMatchObject({ name: 'Ana Restrepo' });
});

test('a movement edit gets the holder’s latest cuadre and when the movement was recorded', async () => {
	const orderId = await onTheRoad();
	await collect(driver, orderId);
	const movement = database
		.prepare('select id from cash_movements order by id desc limit 1')
		.get() as { id: number };
	expect(await getMovementCuadreCheck(db, { id: movement.id, holderEmployeeId: null })).toEqual({
		latestCuadre: null,
		recordedSequence: expect.any(Number)
	});
	await count(driver, '680.000');
	const check = await getMovementCuadreCheck(db, {
		id: movement.id,
		holderEmployeeId: driver.employeeId!
	});
	expect(check.latestCuadre).toMatchObject({ name: 'Carlos Ospina', date: '2026-11-20' });
	expect(check.recordedSequence).toBeLessThan(check.latestCuadre!.sequence);
});

test("a cuadre saves its difference in the marker's attributes, $0 too", async () => {
	await collect(driver, await onTheRoad());
	await count(driver, '650.000');
	await count(driver, '650.000');
	await count(driver, '700.000');
	const markers = database
		.prepare("select attributes from cash_handovers where attributes like '%COUNT%' order by id")
		.all() as { attributes: string }[];
	expect(markers.map(({ attributes }) => JSON.parse(attributes))).toEqual([
		{ kind: 'COUNT', counted: 650000, difference: -30000 },
		{ kind: 'COUNT', counted: 650000, difference: 0 },
		{ kind: 'COUNT', counted: 700000, difference: 50000 }
	]);
});

test("the entrega form brings the chosen giver's statement, Sales reps included", async () => {
	const seller = await fixture.employee({ roles: ['SALES'], full_name: 'Ana Restrepo' });
	await collect(driver, await onTheRoad());
	const asSeller = await getHandoverForm(db, { employee_id: driver.employeeId }, seller);
	expect(asSeller.statement).toMatchObject({
		employeeId: driver.employeeId,
		closing: 680000,
		isOwn: false
	});
	const asManager = await getHandoverForm(db, { employee_id: driver.employeeId }, MANAGER);
	expect(asManager.statement?.closing).toBe(680000);
});

test('the entrega form has no statement when nobody holds cash', async () => {
	expect((await getHandoverForm(db, {}, MANAGER)).statement).toBeNull();
});
