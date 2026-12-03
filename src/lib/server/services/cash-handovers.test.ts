import { isHttpError } from '@sveltejs/kit';
import type { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { Role } from '$lib/roles';
import { ROLE_REFUSED, type Actor } from '../actor';
import { ADMIN, createFixture, MANAGER, TEST_PASSWORD, TEST_PEPPER } from '../db/fixture';
import { recordMovement, recordOffset } from './cash';
import {
	DEPOSITS_CUTOVER,
	findDepositHolder,
	getCashStatement,
	getHandoverForm,
	getPersonWithTab,
	getStatementOpeningRange,
	listHandoverPeople,
	listHandovers,
	listHoldingPeople,
	listPeopleWithTab,
	listReceivers,
	recordHandover
} from './cash-handovers';
import { createEmployee } from './employees';
import { createLogin, deactivateLogin, reassignLogin } from './logins';
import { reportIncident } from './incidents';
import { getOrder, getOrderTimeline, recordOrderPayment } from './orders';
import { recordReceivablePayment } from './receivables';

let db: D1Database;
let database: DatabaseSync;
let fixture: ReturnType<typeof createFixture>;
let driver: Actor;

beforeEach(async () => {
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime(new Date('2026-11-20T17:00:00Z')); // noon in Bogotá
	fixture = createFixture();
	({ db, database } = fixture);
	driver = await fixture.employee({ roles: ['DRIVER'], full_name: 'Carlos Ospina' });
});

afterEach(() => {
	vi.useRealTimers();
});

// An order on its way to the client, worth enough for every payment a test collects on it.
async function onTheRoad(fields: Record<string, unknown> = {}): Promise<number> {
	const line = { product_id: await fixture.product(), qty: 1, unit_price: 5_000_000 };
	return fixture.order({ status: 'OUT_FOR_DELIVERY', order_items: [line], ...fields });
}

// A payment recorded from Despachos by `actor`: a «Pago» of $680.000 in cash today, unless told.
async function collect(actor: Actor, orderId: number, fields: Record<string, string> = {}) {
	const payment = {
		order_id: String(orderId),
		concept: 'INSTALLMENT',
		payment_method: 'CASH',
		amount: '680.000',
		movement_date: '2026-11-20',
		...fields
	};
	const result = await recordOrderPayment(db, payment, actor);
	if (!result.ok) {
		throw new Error(JSON.stringify(result));
	}
	return result.id;
}

// An order back at OUT_FOR_PICKUP holding a $200.000 deposit the office took, for the driver to return.
async function depositToReturn(): Promise<number> {
	const orderId = await onTheRoad({ status: 'OUT_FOR_PICKUP', deposit_amount: 200000 });
	await fixture.payment(orderId, { concept: 'SECURITY_DEPOSIT', amount: '200.000' });
	return orderId;
}

const today = () => ({ employee_id: driver.employeeId, from: '2026-11-20', to: '2026-11-20' });

test('Por entregar is the cash the person collected less the cash they gave back', async () => {
	await collect(driver, await onTheRoad());
	const deposit = { concept: 'SECURITY_DEPOSIT', amount: '300.000' };
	await collect(driver, await onTheRoad({ deposit_amount: 300000 }), deposit);
	await collect(driver, await depositToReturn(), { concept: 'DEPOSIT_REFUND', amount: '200.000' });
	expect((await getCashStatement(db, today(), driver))?.pending).toBe(780000);
});

test('transfers never count: that money is in the bank', async () => {
	await collect(driver, await onTheRoad(), { payment_method: 'TRANSFER' });
	await collect(driver, await depositToReturn(), {
		concept: 'DEPOSIT_REFUND',
		amount: '200.000',
		payment_method: 'TRANSFER',
		bank_account: 'Bancolombia 123'
	});
	expect((await getCashStatement(db, today(), driver))?.pending).toBe(0);
});

test("the manager's offset of the person's movement comes off their tab, not the manager's own", async () => {
	const collected = await collect(driver, await onTheRoad());
	await fixture.payment(await onTheRoad(), { amount: '50.000' });
	const offset = { reverses_id: String(collected), payment_method: 'CASH' };
	await recordOffset(db, { ...offset, movement_date: '2026-11-20' }, MANAGER);
	expect((await getCashStatement(db, today(), driver))?.pending).toBe(0);
});

test("a cuenta de cobro's payment taken in cash is one group under the cuenta, on its taker's tab", async () => {
	const sales = await fixture.employee({ roles: ['SALES'] });
	const client = await fixture.contact();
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
	const statement = await getCashStatement(
		db,
		{ ...today(), employee_id: sales.employeeId },
		sales
	);
	expect(statement?.pending).toBe(600000);
	expect(statement?.groups).toMatchObject([
		{
			orderId: null,
			receivableId,
			movements: [
				{ concept: 'INSTALLMENT', amount: 300000 },
				{ concept: 'INSTALLMENT', amount: 300000 }
			]
		}
	]);
});

type HandoverRow = { person: Actor; amount: number; date: string; note?: string };

// The manager, on payroll: what they receive goes into the drawer.
const theManager = () => fixture.employee({ roles: ['MANAGER'], full_name: 'Gloria Cárdenas' });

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

test('Por entregar is all-time, whatever the range, less every handover', async () => {
	const orderId = await onTheRoad();
	await collect(driver, orderId, { movement_date: '2026-11-02' });
	await collect(driver, orderId, { amount: '120.000' });
	await addHandover({ person: driver, amount: 600000, date: '2026-11-03' });
	const statement = await getCashStatement(db, today(), driver);
	expect(statement?.pending).toBe(200000);
});

// Before the range: $680.000 collected on Nov 2. In it: $600.000 handed over on Nov 3, $120.000
// collected today.
async function tabAcrossNovember(): Promise<void> {
	const orderId = await onTheRoad();
	await collect(driver, orderId, { movement_date: '2026-11-02' });
	await addHandover({ person: driver, amount: 600000, date: '2026-11-03' });
	await collect(driver, orderId, { amount: '120.000' });
}

test('the breakdown runs from what the person held the day before Desde to Por entregar today', async () => {
	await tabAcrossNovember();
	const range = { employee_id: driver.employeeId, from: '2026-11-03', to: '2026-11-20' };
	expect((await getCashStatement(db, range, driver))?.breakdown).toEqual({
		openingDate: '2026-11-02',
		opening: 680000,
		movements: 120000,
		handovers: -600000,
		closing: 200000,
		closingDate: null
	});
});

test('a range ending before today closes the breakdown on Hasta, not on Por entregar', async () => {
	await tabAcrossNovember();
	const range = { employee_id: driver.employeeId, from: '2026-11-03', to: '2026-11-10' };
	const statement = await getCashStatement(db, range, driver);
	expect(statement?.pending).toBe(200000);
	expect(statement?.breakdown).toEqual({
		openingDate: '2026-11-02',
		opening: 680000,
		movements: 0,
		handovers: -600000,
		closing: 80000,
		closingDate: '2026-11-10'
	});
});

test("the range lists the person's movements grouped by order, transfers marked as not counting", async () => {
	const first = await onTheRoad({ deposit_amount: 300000 });
	const second = await onTheRoad();
	await collect(driver, first, { movement_date: '2026-11-19' });
	await collect(driver, second, { amount: '90.000' });
	await collect(driver, first, {
		concept: 'SECURITY_DEPOSIT',
		amount: '300.000',
		payment_method: 'TRANSFER'
	});
	await fixture.payment(second, { amount: '10.000' });
	await collect(driver, first, { movement_date: '2026-11-21' });
	const statement = await getCashStatement(db, today(), driver);
	expect(statement?.groups).toEqual([
		{
			orderId: first,
			receivableId: null,
			movements: [
				{
					id: 3,
					concept: 'SECURITY_DEPOSIT',
					paymentMethod: 'TRANSFER',
					amount: 300000,
					movementDate: '2026-11-20',
					receiptNumber: 3,
					counted: null,
					keptAs: null,
					isDeposit: false,
					description: null,
					recordedBy: driver.username,
					corrects: null
				}
			]
		},
		{
			orderId: second,
			receivableId: null,
			movements: [
				{
					id: 2,
					concept: 'INSTALLMENT',
					paymentMethod: 'CASH',
					amount: 90000,
					movementDate: '2026-11-20',
					receiptNumber: 2,
					counted: 90000,
					keptAs: null,
					isDeposit: false,
					description: null,
					recordedBy: driver.username,
					corrects: null
				}
			]
		}
	]);
});

test("the range lists the person's entregas, given and received, and only theirs", async () => {
	const seller = await fixture.employee({ roles: ['SALES'], full_name: 'Ana Restrepo' });
	const manager = await theManager();
	await collect(driver, await onTheRoad(), { movement_date: '2026-11-01' });
	await addHandover({ person: driver, amount: 80000, date: '2026-11-01' });
	const received = {
		employee_id: String(driver.employeeId),
		amount: '500.000',
		handover_date: '2026-11-03',
		note: 'Faltaron $100.000'
	};
	expect(await recordHandover(db, received, seller)).toMatchObject({ ok: true });
	const passedOn = {
		employee_id: String(seller.employeeId),
		receiver_employee_id: String(manager.employeeId),
		amount: '500.000',
		handover_date: '2026-11-04'
	};
	expect(await recordHandover(db, passedOn, MANAGER)).toMatchObject({ ok: true });
	const statement = await getCashStatement(
		db,
		{ employee_id: seller.employeeId, from: '2026-11-02', to: '2026-11-20' },
		seller
	);
	expect(statement?.pending).toBe(0);
	expect(statement?.handovers).toEqual([
		{
			id: 3,
			amount: 500000,
			depositsAmount: 0,
			orderIds: [],
			handoverDate: '2026-11-04',
			counterpart: 'Gloria Cárdenas',
			isReceived: false,
			note: null,
			recordedBy: 'manager'
		},
		{
			id: 2,
			amount: 500000,
			depositsAmount: 0,
			orderIds: [],
			handoverDate: '2026-11-03',
			counterpart: 'Carlos Ospina',
			isReceived: true,
			note: 'Faltaron $100.000',
			recordedBy: seller.username
		}
	]);
});

async function statusOf(promise: Promise<unknown>): Promise<number | undefined> {
	try {
		await promise;
		return undefined;
	} catch (thrown) {
		return isHttpError(thrown) ? thrown.status : undefined;
	}
}

test('a non-manager reads only their own tab; the manager reads anyone who has one', async () => {
	const seller = await fixture.employee({ roles: ['SALES'] });
	const sellersTab = { ...today(), employee_id: seller.employeeId };
	expect(await getCashStatement(db, sellersTab, driver)).toBeNull();
	expect(await statusOf(getCashStatement(db, sellersTab, seller))).toBeUndefined();
	expect(await statusOf(getCashStatement(db, sellersTab, MANAGER))).toBeUndefined();
	expect(await statusOf(getCashStatement(db, sellersTab, null))).toBe(401);
});

const tabOf = (actor: Actor) => ({ ...today(), employee_id: actor.employeeId });

test("a statement's «Registrar entrega» is the drawer's and a Sales rep's, and says whose own it is", async () => {
	const seller = await fixture.employee({ roles: ['SALES'] });
	expect(await getCashStatement(db, today(), driver)).toMatchObject({
		allows: { record: ROLE_REFUSED },
		isOwn: true
	});
	expect(await getCashStatement(db, tabOf(seller), seller)).toMatchObject({
		allows: { record: null },
		isOwn: true
	});
	expect(await getCashStatement(db, today(), MANAGER)).toMatchObject({
		allows: { record: null },
		isOwn: false
	});
});

test('managers and admins have no tab, nor does the warehouse, which takes no cash', async () => {
	const manager = await fixture.employee({ roles: ['MANAGER'] });
	const boss = await fixture.employee({ roles: ['SALES', 'MANAGER'] });
	const warehouse = await fixture.employee({ roles: ['WAREHOUSE'] });
	expect(await getCashStatement(db, tabOf(manager), manager)).toBeNull();
	expect(await getCashStatement(db, tabOf(boss), boss)).toBeNull();
	expect(await statusOf(getCashStatement(db, tabOf(warehouse), warehouse))).toBe(403);
	expect(await getCashStatement(db, { ...today(), employee_id: 999 }, manager)).toBeNull();
});

// A login of nobody on payroll: it holds no tab.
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
		{ employeeId: seller.employeeId, name: 'Ana Restrepo', pending: 0, depositsHeld: 0 },
		{ employeeId: driver.employeeId, name: 'Carlos Ospina', pending: 0, depositsHeld: 0 },
		{ employeeId: leaving.employeeId, name: 'Wilson Mejía', pending: 680000, depositsHeld: 0 }
	]);
	expect(await statusOf(listPeopleWithTab(db, driver))).toBe(403);
});

test('the range is today unless given; an unreadable end is today too', async () => {
	const yesterdays = await onTheRoad();
	const todays = await onTheRoad();
	await collect(driver, yesterdays, { movement_date: '2026-11-19' });
	await collect(driver, todays);
	const statement = await getCashStatement(
		db,
		{ employee_id: driver.employeeId, from: 'ayer' },
		driver
	);
	expect(statement?.range).toEqual({ from: '2026-11-20', to: '2026-11-20' });
	expect(statement?.groups.map(({ orderId }) => orderId)).toEqual([todays]);
});

test('a recorded handover lowers the tab by the amount received; a shortfall stays on it', async () => {
	const manager = await theManager();
	await collect(driver, await onTheRoad());
	const result = await recordHandover(
		db,
		{
			employee_id: String(driver.employeeId),
			receiver_employee_id: String(manager.employeeId),
			amount: '600.000',
			handover_date: '2026-11-20',
			note: 'Faltaron'
		},
		MANAGER
	);
	expect(result).toEqual({ ok: true, id: 1 });
	const statement = await getCashStatement(db, today(), driver);
	expect(statement?.pending).toBe(80000);
	expect(statement?.handovers).toMatchObject([
		{ id: 1, amount: 600000, isReceived: false, counterpart: 'Gloria Cárdenas', note: 'Faltaron' }
	]);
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
	expect((await getCashStatement(db, today(), MANAGER))?.pending).toBe(380000);
	expect((await getCashStatement(db, tabOf(seller), seller))?.pending).toBe(200000);
	expect(
		await recordHandover(db, { ...handover, employee_id: String(manager.employeeId) }, ADMIN)
	).toMatchObject({
		ok: false,
		errors: { employee_id: 'Esa persona no tiene efectivo por entregar' }
	});
});

// «Salida» of supplies in cash, paid out of the driver's tab unless told otherwise.
function supplies(fields: Record<string, string> = {}) {
	return {
		direction: 'OUT',
		concept: 'SUPPLIES_EXPENSE',
		description: 'Compra de jabón y desinfectante',
		payee: 'Almacén Éxito Laureles',
		payment_method: 'CASH',
		amount: '85.000',
		movement_date: '2026-11-20',
		paid_by_employee_id: String(driver.employeeId),
		...fields
	};
}

test('an expense «Pagado por» the person comes off their tab and shows in their statement, recorded by the manager', async () => {
	await collect(driver, await onTheRoad());
	await recordMovement(db, supplies(), MANAGER);
	const statement = await getCashStatement(db, today(), driver);
	expect(statement?.pending).toBe(595000);
	expect(statement?.groups[0]).toEqual({
		orderId: null,
		receivableId: null,
		movements: [
			{
				id: 2,
				concept: 'SUPPLIES_EXPENSE',
				paymentMethod: 'CASH',
				amount: -85000,
				movementDate: '2026-11-20',
				receiptNumber: 1,
				counted: -85000,
				keptAs: null,
				isDeposit: false,
				description: 'Compra de jabón y desinfectante',
				recordedBy: 'manager',
				corrects: null
			}
		]
	});
	expect(await listPeopleWithTab(db, MANAGER)).toEqual([
		{ employeeId: driver.employeeId, name: 'Carlos Ospina', pending: 595000, depositsHeld: 0 }
	]);
});

test('the offset of an expense «Pagado por» the person lands on their tab and restores it', async () => {
	await collect(driver, await onTheRoad());
	const expense = await recordMovement(db, supplies(), MANAGER);
	await recordOffset(
		db,
		{
			reverses_id: String(expense.ok ? expense.id : 0),
			description: 'Corrige el comprobante de egreso # 0001',
			payee: 'Almacén Éxito Laureles',
			payment_method: 'CASH',
			movement_date: '2026-11-20'
		},
		MANAGER
	);
	const statement = await getCashStatement(db, today(), driver);
	expect(statement?.pending).toBe(680000);
	expect(statement?.groups.flatMap(({ movements }) => movements.map(({ id }) => id))).toEqual([
		3, 2, 1
	]);
});

test('a correction names the receipt it corrects; the original stays in the list', async () => {
	await collect(driver, await onTheRoad());
	const expense = await recordMovement(db, supplies(), MANAGER);
	await recordOffset(
		db,
		{
			reverses_id: String(expense.ok ? expense.id : 0),
			description: 'Corrige el comprobante de egreso # 0001',
			payee: 'Almacén Éxito Laureles',
			payment_method: 'CASH',
			movement_date: '2026-11-20'
		},
		MANAGER
	);
	const statement = await getCashStatement(db, today(), driver);
	expect(statement?.groups.flatMap(({ movements }) => movements)).toMatchObject([
		{ id: 3, amount: 85000, corrects: { receiptNumber: 1, amount: -85000 } },
		{ id: 2, amount: -85000, corrects: null },
		{ id: 1, corrects: null }
	]);
});

test('an expense without «Pagado por» leaves every tab unchanged', async () => {
	const seller = await fixture.employee({ roles: ['SALES'], full_name: 'Diana Zuluaga' });
	await collect(driver, await onTheRoad());
	await recordMovement(db, supplies({ description: 'Jabón', paid_by_employee_id: '' }), MANAGER);
	expect((await getCashStatement(db, today(), driver))?.pending).toBe(680000);
	expect(await listPeopleWithTab(db, MANAGER)).toEqual([
		{ employeeId: driver.employeeId, name: 'Carlos Ospina', pending: 680000, depositsHeld: 0 },
		{ employeeId: seller.employeeId, name: 'Diana Zuluaga', pending: 0, depositsHeld: 0 }
	]);
});

// The order's one line, lost at pickup: an active incident, for a cobro por novedad.
async function reportLostChair(orderId: number) {
	const order = await getOrder(db, orderId, MANAGER);
	const items = [{ product_id: order?.items[0].product_id, qty: 1, outcome: 'LOST' }];
	const input = { order_id: String(orderId), incident_description: 'Se perdió', items };
	return reportIncident(db, input, driver);
}

// From the cutover on, a cash deposit is tracked order by order: Depósitos de clientes.
const AFTER_CUTOVER = { movement_date: DEPOSITS_CUTOVER };
const tabAfterCutover = (actor: Actor) => ({
	employee_id: actor.employeeId,
	from: DEPOSITS_CUTOVER,
	to: DEPOSITS_CUTOVER
});

// The driver collects a $300.000 cash deposit on the order on its way, after the cutover.
async function depositCollected(actor: Actor): Promise<number> {
	const orderId = await onTheRoad({ deposit_amount: 300000 });
	await collect(actor, orderId, {
		...AFTER_CUTOVER,
		concept: 'SECURITY_DEPOSIT',
		amount: '300.000'
	});
	return orderId;
}

test("a cash deposit from the cutover on leaves its collector's Efectivo por entregar for their Depósitos de clientes, by order", async () => {
	const orderId = await depositCollected(driver);
	await collect(driver, orderId, AFTER_CUTOVER);
	const statement = await getCashStatement(db, tabAfterCutover(driver), driver);
	expect(statement).toMatchObject({
		pending: 680000,
		depositsHeld: 300000,
		deposits: [{ orderId, clientName: expect.any(String), amount: 300000 }]
	});
	expect(
		statement?.groups[0].movements.map(({ concept, counted, isDeposit }) => ({
			concept,
			counted,
			isDeposit
		}))
	).toEqual([
		{ concept: 'INSTALLMENT', counted: 680000, isDeposit: false },
		{ concept: 'SECURITY_DEPOSIT', counted: null, isDeposit: true }
	]);
	expect(await listPeopleWithTab(db, MANAGER)).toEqual([
		{ employeeId: driver.employeeId, name: 'Carlos Ospina', pending: 680000, depositsHeld: 300000 }
	]);
});

test('a deposit given back in cash by its holder leaves Depósitos de clientes and Efectivo por entregar as they were', async () => {
	const orderId = await depositCollected(driver);
	await fixture.advanceTo(orderId, 'OUT_FOR_PICKUP');
	await collect(driver, orderId, {
		...AFTER_CUTOVER,
		concept: 'DEPOSIT_REFUND',
		amount: '300.000'
	});
	expect(await getCashStatement(db, tabAfterCutover(driver), driver)).toMatchObject({
		pending: 0,
		depositsHeld: 0,
		deposits: []
	});
});

test("a deposit given back by transfer, or kept for a cobro por novedad, becomes company cash in its holder's Efectivo por entregar", async () => {
	const refunded = await depositCollected(driver);
	await fixture.advanceTo(refunded, 'OUT_FOR_PICKUP');
	await collect(driver, refunded, {
		...AFTER_CUTOVER,
		concept: 'DEPOSIT_REFUND',
		amount: '300.000',
		payment_method: 'TRANSFER',
		bank_account: 'Bancolombia 123'
	});
	const kept = await depositCollected(driver);
	await fixture.advanceTo(kept, 'OUT_FOR_PICKUP');
	expect(await reportLostChair(kept)).toMatchObject({ ok: true });
	await collect(driver, kept, {
		...AFTER_CUTOVER,
		concept: 'DAMAGE_CHARGE',
		fee_source: 'DEPOSIT',
		description: 'Silla perdida',
		amount: '80.000'
	});
	const statement = await getCashStatement(db, tabAfterCutover(driver), driver);
	expect(statement).toMatchObject({
		pending: 380000,
		depositsHeld: 220000,
		deposits: [{ orderId: kept, amount: 220000 }]
	});
	const keptRows = statement?.groups
		.flatMap(({ movements }) => movements)
		.filter(({ keptAs }) => null !== keptAs)
		.map(({ keptAs, counted }) => ({ keptAs, counted }));
	expect(keptRows).toEqual([
		{ keptAs: 'RETAINED', counted: 80000 },
		{ keptAs: 'TRANSFER', counted: 300000 }
	]);
});

test("a deposit refunded by transfer counts on its holder's statement, entering Por entregar", async () => {
	const seller = await fixture.employee({ roles: ['SALES'] });
	const orderId = await onTheRoad({ deposit_amount: 50000 });
	await collect(seller, orderId, {
		...AFTER_CUTOVER,
		concept: 'SECURITY_DEPOSIT',
		amount: '50.000'
	});
	const before = await getCashStatement(db, tabAfterCutover(seller), seller);
	expect(before).toMatchObject({ pending: 0, depositsHeld: 50000 });
	await fixture.advanceTo(orderId, 'OUT_FOR_PICKUP');
	await collect(driver, orderId, {
		...AFTER_CUTOVER,
		concept: 'DEPOSIT_REFUND',
		amount: '50.000',
		payment_method: 'TRANSFER',
		bank_account: 'Bancolombia 123'
	});
	const statement = await getCashStatement(db, tabAfterCutover(seller), seller);
	expect(statement).toMatchObject({ pending: 50000, depositsHeld: 0 });
	expect(statement?.groups[0].movements).toMatchObject([
		{ concept: 'DEPOSIT_REFUND', amount: -50000, counted: 50000, keptAs: 'TRANSFER' },
		{ concept: 'SECURITY_DEPOSIT', counted: null, keptAs: null }
	]);
	const rows = statement!.groups.flatMap(({ movements }) => movements);
	const rowsSum = rows.reduce((total, { counted }) => total + (counted ?? 0), 0);
	const { opening, movements, handovers, closing } = statement!.breakdown;
	expect(movements).toBe(50000);
	expect(rowsSum).toBe(movements);
	expect(opening + movements + handovers).toBe(closing);
	const recorder = await getCashStatement(db, tabAfterCutover(driver), driver);
	expect(recorder?.groups[0].movements).toMatchObject([{ counted: null, keptAs: null }]);
});

test('only the holder gives a deposit back in cash; one in the drawer, only the manager or admin; by transfer, anyone who may', async () => {
	const seller = await fixture.employee({ roles: ['SALES'] });
	const held = await depositCollected(seller);
	await fixture.advanceTo(held, 'OUT_FOR_PICKUP');
	const refund = { ...AFTER_CUTOVER, concept: 'DEPOSIT_REFUND', amount: '300.000' };
	const refused = await recordOrderPayment(
		db,
		{ order_id: String(held), payment_method: 'CASH', ...refund },
		driver
	);
	expect(refused).toMatchObject({
		ok: false,
		message: expect.stringMatching(
			/^El depósito lo tiene .*: solo esa persona lo devuelve en efectivo\.$/
		)
	});
	expect(
		await recordOrderPayment(
			db,
			{ order_id: String(held), payment_method: 'CASH', ...refund },
			MANAGER
		)
	).toMatchObject({ ok: false });
	const byTransfer = {
		order_id: String(held),
		payment_method: 'TRANSFER',
		bank_account: 'Bancolombia 123',
		...refund
	};
	expect(await recordOrderPayment(db, byTransfer, driver)).toMatchObject({ ok: true });
	const inDrawer = await onTheRoad({ status: 'OUT_FOR_PICKUP', deposit_amount: 200000 });
	await fixture.payment(inDrawer, {
		...AFTER_CUTOVER,
		concept: 'SECURITY_DEPOSIT',
		amount: '200.000'
	});
	const drawerRefund = {
		order_id: String(inDrawer),
		payment_method: 'CASH',
		...refund,
		amount: '200.000'
	};
	expect(await recordOrderPayment(db, drawerRefund, driver)).toMatchObject({
		ok: false,
		message:
			'El depósito está en la caja: solo el Gerente o el Administrador lo devuelve en efectivo.'
	});
	expect(await recordOrderPayment(db, drawerRefund, MANAGER)).toMatchObject({ ok: true });
});

test("deposits before the cutover keep the old rule: on the collector's Efectivo por entregar, held by nobody", async () => {
	const orderId = await onTheRoad({ deposit_amount: 300000 });
	await collect(driver, orderId, { concept: 'SECURITY_DEPOSIT', amount: '300.000' });
	expect(await getCashStatement(db, today(), driver)).toMatchObject({
		pending: 300000,
		depositsHeld: 0,
		deposits: []
	});
});

test("a deposit collected before the cutover keeps the old rule after it: its cash refund comes off the refunder's Efectivo por entregar", async () => {
	const orderId = await onTheRoad({ status: 'OUT_FOR_PICKUP', deposit_amount: 300000 });
	await collect(driver, orderId, { concept: 'SECURITY_DEPOSIT', amount: '300.000' });
	await collect(driver, orderId, {
		...AFTER_CUTOVER,
		concept: 'DEPOSIT_REFUND',
		amount: '300.000'
	});
	expect(await findDepositHolder(db, orderId)).toEqual({ kind: 'untracked' });
	expect(await getCashStatement(db, tabAfterCutover(driver), driver)).toMatchObject({
		pending: 0,
		depositsHeld: 0,
		groups: [{ movements: [{ concept: 'DEPOSIT_REFUND', counted: -300000, isDeposit: false }] }]
	});
});

test("an offset dated after the cutover follows its deposit's side: one collected before it leaves the collector's Efectivo por entregar", async () => {
	const orderId = await onTheRoad({ deposit_amount: 300000 });
	const deposit = await collect(driver, orderId, {
		concept: 'SECURITY_DEPOSIT',
		amount: '300.000'
	});
	const offset = { reverses_id: String(deposit), payment_method: 'CASH', ...AFTER_CUTOVER };
	expect(await recordOffset(db, offset, MANAGER)).toMatchObject({ ok: true });
	const statement = await getCashStatement(db, tabAfterCutover(driver), driver);
	expect(statement).toMatchObject({ pending: 0, depositsHeld: 0 });
	expect(statement?.groups[0].movements).toMatchObject([{ counted: -300000, isDeposit: false }]);
});

test("one person's tab opens by employee id; the drawer's and an unreadable id don't", async () => {
	const manager = await theManager();
	expect(await getPersonWithTab(db, String(driver.employeeId), MANAGER)).toEqual({
		employeeId: driver.employeeId,
		name: 'Carlos Ospina',
		pending: 0,
		depositsHeld: 0
	});
	expect(await getPersonWithTab(db, String(manager.employeeId), MANAGER)).toBeNull();
	expect(await getPersonWithTab(db, 'carlos', MANAGER)).toBeNull();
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

test('a login reassigned to a new hire starts them on an empty tab; the old employee keeps what they hold', async () => {
	const orderId = await depositCollected(driver);
	await collect(driver, orderId, AFTER_CUTOVER);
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
	const newHire: Actor = { ...driver, employeeId: hired.id };
	expect(await getCashStatement(db, tabAfterCutover(newHire), newHire)).toMatchObject({
		pending: 0,
		depositsHeld: 0
	});
	expect(await getCashStatement(db, tabAfterCutover(driver), MANAGER)).toMatchObject({
		pending: 680000,
		depositsHeld: 300000
	});
	expect(await listPeopleWithTab(db, MANAGER)).toEqual([
		{ employeeId: driver.employeeId, name: 'Carlos Ospina', pending: 680000, depositsHeld: 300000 },
		{ employeeId: hired.id, name: 'Wilson Mejía', pending: 0, depositsHeld: 0 }
	]);
});

// An entrega `receiver` records from `giver`, unless `recordedBy` someone else: the giver's whole
// figure and every deposit they hold, unless told.
type Receiving = { receiver: Actor; giver: Actor; recordedBy?: Actor };

async function receive(
	{ receiver, giver, recordedBy = receiver }: Receiving,
	fields: Record<string, unknown> = {}
) {
	const held = await getCashStatement(db, tabAfterCutover(giver), MANAGER);
	return recordHandover(
		db,
		{
			employee_id: String(giver.employeeId),
			receiver_employee_id: String(receiver.employeeId),
			amount: String(held?.pending ?? 0),
			handover_date: DEPOSITS_CUTOVER,
			deposits: held?.deposits.map(({ orderId }) => String(orderId)) ?? [],
			...fields
		},
		recordedBy
	);
}

test('an entrega with cash and ticked deposits moves both to the Sales rep who receives it; the unticked deposit stays with the giver', async () => {
	const seller = await fixture.employee({ roles: ['SALES'] });
	const ticked = await depositCollected(driver);
	const unticked = await depositCollected(driver);
	await collect(driver, ticked, AFTER_CUTOVER);
	expect(
		await receive(
			{ receiver: seller, giver: driver },
			{ amount: '500.000', deposits: [String(ticked)] }
		)
	).toMatchObject({ ok: true });
	expect(await getCashStatement(db, tabAfterCutover(driver), driver)).toMatchObject({
		pending: 180000,
		deposits: [{ orderId: unticked, amount: 300000 }]
	});
	expect(await getCashStatement(db, tabAfterCutover(seller), seller)).toMatchObject({
		pending: 500000,
		deposits: [{ orderId: ticked, amount: 300000 }]
	});
});

test('a Sales rep passes what she received on to the manager: cash and deposits leave every tab for the drawer', async () => {
	const seller = await fixture.employee({ roles: ['SALES'] });
	const manager = await theManager();
	const orderId = await depositCollected(driver);
	await collect(driver, orderId, AFTER_CUTOVER);
	expect(await receive({ receiver: seller, giver: driver })).toMatchObject({ ok: true });
	expect(await receive({ receiver: manager, giver: seller, recordedBy: ADMIN })).toMatchObject({
		ok: true
	});
	for (const person of [driver, seller]) {
		expect(await getCashStatement(db, tabAfterCutover(person), MANAGER)).toMatchObject({
			pending: 0,
			deposits: []
		});
	}
	expect(await findDepositHolder(db, orderId)).toEqual({ kind: 'drawer' });
	expect(await listPeopleWithTab(db, MANAGER)).toMatchObject([
		{ pending: 0, depositsHeld: 0 },
		{ pending: 0, depositsHeld: 0 }
	]);
});

test('a deposit kept before an entrega stays company cash with whoever held it then', async () => {
	const seller = await fixture.employee({ roles: ['SALES'] });
	const kept = await depositCollected(driver);
	await fixture.advanceTo(kept, 'OUT_FOR_PICKUP');
	expect(await reportLostChair(kept)).toMatchObject({ ok: true });
	await collect(driver, kept, {
		...AFTER_CUTOVER,
		concept: 'DAMAGE_CHARGE',
		fee_source: 'DEPOSIT',
		description: 'Silla perdida',
		amount: '80.000'
	});
	expect(await receive({ receiver: seller, giver: driver }, { amount: '0' })).toMatchObject({
		ok: true
	});
	expect(await getCashStatement(db, tabAfterCutover(driver), driver)).toMatchObject({
		pending: 80000,
		deposits: []
	});
	expect(await getCashStatement(db, tabAfterCutover(seller), seller)).toMatchObject({
		pending: 0,
		deposits: [{ orderId: kept, amount: 220000 }]
	});
});

test('refused: an entrega with neither cash nor deposits, a driver receiving, giving to oneself, cash above the figure, a deposit the giver does not hold', async () => {
	const seller = await fixture.employee({ roles: ['SALES'] });
	const otherDriver = await fixture.employee({ roles: ['DRIVER'] });
	const held = await depositCollected(driver);
	const notHeld = await depositCollected(otherDriver);
	await collect(driver, held, AFTER_CUTOVER);
	expect(
		await receive({ receiver: seller, giver: driver }, { amount: '0', deposits: [] })
	).toMatchObject({
		ok: false,
		message: 'La entrega no lleva efectivo ni depósitos'
	});
	expect(
		await receive({ receiver: otherDriver, giver: driver, recordedBy: MANAGER })
	).toMatchObject({
		ok: false,
		message: 'Un conductor no recibe entregas: escoge un vendedor, el Gerente o el Administrador'
	});
	expect(
		await receive({ receiver: seller, giver: seller }, { amount: '0', deposits: [] })
	).toMatchObject({
		ok: false,
		message: 'Quien recibe no puede ser quien entregó'
	});
	expect(await receive({ receiver: seller, giver: driver }, { amount: '680.001' })).toMatchObject({
		ok: false,
		errors: { amount: 'Supera lo que tiene por entregar: $680.000' }
	});
	expect(
		await receive({ receiver: seller, giver: driver }, { deposits: [String(notHeld)] })
	).toMatchObject({
		ok: false,
		errors: { deposits: `El depósito del pedido #${notHeld} no lo tiene quien entregó` }
	});
	expect(await getCashStatement(db, tabAfterCutover(seller), seller)).toMatchObject({
		pending: 0,
		deposits: [],
		handovers: []
	});
});

test("the order's timeline names who received its deposit", async () => {
	const seller = await fixture.employee({ roles: ['SALES'], full_name: 'Ana Restrepo' });
	const orderId = await depositCollected(driver);
	expect(await receive({ receiver: seller, giver: driver, recordedBy: MANAGER })).toMatchObject({
		ok: true
	});
	const timeline = await getOrderTimeline(db, orderId, MANAGER);
	expect(timeline?.[0]).toMatchObject({
		action: 'DEPOSIT_RECEIVED',
		depositReceiver: 'Ana Restrepo',
		actorUsername: 'manager'
	});
});

test('«De» lists the drivers and Sales reps holding cash or deposits, the receiver aside, each with their deposits', async () => {
	const seller = await fixture.employee({ roles: ['SALES'], full_name: 'Ana Restrepo' });
	const otherSeller = await fixture.employee({ roles: ['SALES'], full_name: 'Beatriz Gómez' });
	await fixture.employee({ roles: ['DRIVER'], full_name: 'Diego Arango' });
	const orderId = await depositCollected(driver);
	await collect(seller, await onTheRoad(), AFTER_CUTOVER);
	await collect(otherSeller, await onTheRoad(), AFTER_CUTOVER);
	const sellersForm = await getHandoverForm(db, { employee_id: String(driver.employeeId) }, seller);
	expect(sellersForm.givers).toEqual([
		{ employeeId: otherSeller.employeeId, name: 'Beatriz Gómez', pending: 680000, depositsHeld: 0 },
		{ employeeId: driver.employeeId, name: 'Carlos Ospina', pending: 0, depositsHeld: 300000 }
	]);
	expect(sellersForm.giver?.deposits).toMatchObject([{ orderId, amount: 300000 }]);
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
	await depositCollected(driver);
	await collect(seller, await onTheRoad(), AFTER_CUTOVER);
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

test('«A» offers the Sales reps, the manager and the admin on payroll, by name; never a driver', async () => {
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

// The entregas list: every person's, mixed. Today, Friday 20 Nov 2026, is in the week of 16–22 Nov.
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
			receiver: 'Gloria Cárdenas',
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
	for (let day = 0; day < 22; day++) {
		await addHandover({ person: driver, amount: 10000, date: '2026-11-17' });
	}
	await addHandover({ person: driver, amount: 50000, date: '2026-11-10' });
	const first = await entregasOf();
	expect(first.handovers).toHaveLength(20);
	expect(first).toMatchObject({
		count: 22,
		pageCount: 2,
		totals: { amount: 220000, depositsAmount: 0, total: 220000 }
	});
	const last = await entregasOf({ page: '9' });
	expect(last.filters.page).toBe(2);
	expect(last.handovers.map(({ id }) => id)).toEqual([2, 1]);
	expect(last.totals).toEqual(first.totals);
});

test("a Sales rep's onward entrega counts at each hop, cash and deposits, with the deposits' orders", async () => {
	const seller = await fixture.employee({ roles: ['SALES'], full_name: 'Ana Restrepo' });
	const manager = await theManager();
	const orderId = await depositCollected(driver);
	await collect(driver, orderId, AFTER_CUTOVER);
	await receive({ receiver: seller, giver: driver }, { note: 'Todo' });
	await receive({ receiver: manager, giver: seller });
	const list = await entregasOf({ from: DEPOSITS_CUTOVER, to: DEPOSITS_CUTOVER });
	expect(list.handovers).toEqual([
		{
			id: 2,
			handoverDate: DEPOSITS_CUTOVER,
			giver: 'Ana Restrepo',
			receiver: 'Gloria Cárdenas',
			amount: 680000,
			depositsAmount: 300000,
			orderIds: [orderId],
			note: null
		},
		expect.objectContaining({
			id: 1,
			giver: 'Carlos Ospina',
			receiver: 'Ana Restrepo',
			note: 'Todo'
		})
	]);
	expect(list.totals).toEqual({ amount: 1360000, depositsAmount: 600000, total: 1960000 });
});

test('the summary lists the drivers and Sales reps holding cash or deposits now, whatever the range; those at zero are hidden', async () => {
	const seller = await fixture.employee({ roles: ['SALES'], full_name: 'Ana Restrepo' });
	await fixture.employee({ roles: ['DRIVER'], full_name: 'Diego Arango' });
	await depositCollected(seller);
	await collect(driver, await onTheRoad(), { movement_date: '2026-11-01' });
	expect(await listHoldingPeople(db, MANAGER)).toEqual({
		people: [
			{
				employeeId: seller.employeeId,
				name: 'Ana Restrepo',
				pending: 0,
				depositsHeld: 300000,
				total: 300000
			},
			{
				employeeId: driver.employeeId,
				name: 'Carlos Ospina',
				pending: 680000,
				depositsHeld: 0,
				total: 680000
			}
		],
		totals: { pending: 680000, depositsHeld: 300000, total: 980000 },
		allows: { record: null }
	});
});

test('a driver or Sales rep reads only their own row on the summary, even at $0; the warehouse none', async () => {
	const seller = await fixture.employee({ roles: ['SALES'], full_name: 'Ana Restrepo' });
	const warehouse = await fixture.employee({ roles: ['WAREHOUSE'] });
	await depositCollected(seller);
	expect(await listHoldingPeople(db, driver)).toMatchObject({
		people: [{ employeeId: driver.employeeId, name: 'Carlos Ospina', pending: 0, depositsHeld: 0 }],
		totals: { pending: 0, depositsHeld: 0, total: 0 },
		allows: { record: ROLE_REFUSED }
	});
	expect(await listHoldingPeople(db, seller)).toMatchObject({
		people: [
			{ employeeId: seller.employeeId, name: 'Ana Restrepo', pending: 0, depositsHeld: 300000 }
		],
		totals: { pending: 0, depositsHeld: 300000, total: 300000 },
		allows: { record: null }
	});
	expect(await statusOf(listHoldingPeople(db, warehouse))).toBe(403);
});

// Today, in these tests, is Friday 2026-11-20.
const openingRange = (actor: Actor) =>
	getStatementOpeningRange(db, { employee_id: actor.employeeId }, MANAGER);

test('a person who handed everything in last week opens from the day after that handover through today', async () => {
	const orderId = await onTheRoad();
	await collect(driver, orderId, { movement_date: '2026-11-03', amount: '100.000' });
	await addHandover({ person: driver, amount: 100000, date: '2026-11-05' });
	await collect(driver, orderId, { movement_date: '2026-11-10' });
	await addHandover({ person: driver, amount: 680000, date: '2026-11-12' });
	await collect(driver, orderId, { movement_date: '2026-11-17', amount: '120.000' });
	expect(await openingRange(driver)).toEqual({ from: '2026-11-13', to: '2026-11-20' });
});

test('a person whose Total never closed at $0 or less opens from the day of their first movement or entrega', async () => {
	const orderId = await onTheRoad();
	await collect(driver, orderId, { movement_date: '2026-11-02' });
	await addHandover({ person: driver, amount: 600000, date: '2026-11-05' });
	await collect(driver, orderId, { movement_date: '2026-11-18', amount: '120.000' });
	expect(await openingRange(driver)).toEqual({ from: '2026-11-02', to: '2026-11-20' });
});

test('a person at $0 or less now opens on this week, Monday to Sunday', async () => {
	const seller = await fixture.employee({ roles: ['SALES'] });
	await collect(driver, await onTheRoad(), { movement_date: '2026-11-10' });
	await addHandover({ person: driver, amount: 680000, date: '2026-11-12' });
	const thisWeek = { from: '2026-11-16', to: '2026-11-22' };
	expect(await openingRange(driver)).toEqual(thisWeek);
	expect(await openingRange(seller)).toEqual(thisWeek);
});

test('a Total that dipped to $0 by deposits alone counts as a zero', async () => {
	vi.setSystemTime(new Date('2026-12-10T17:00:00Z'));
	const orderId = await depositCollected(driver);
	await fixture.advanceTo(orderId, 'OUT_FOR_PICKUP');
	await collect(driver, orderId, {
		concept: 'DEPOSIT_REFUND',
		amount: '300.000',
		movement_date: '2026-12-08'
	});
	await collect(driver, await onTheRoad({ deposit_amount: 300000 }), {
		concept: 'SECURITY_DEPOSIT',
		amount: '300.000',
		movement_date: '2026-12-09'
	});
	expect(await openingRange(driver)).toEqual({ from: '2026-12-09', to: '2026-12-10' });
});

test("a driver's own statement opens since they last held nothing; someone else's doesn't open for them", async () => {
	const seller = await fixture.employee({ roles: ['SALES'] });
	await collect(driver, await onTheRoad(), { movement_date: '2026-11-17' });
	const range = (employeeId: number | null) =>
		getStatementOpeningRange(db, { employee_id: employeeId }, driver);
	expect(await range(driver.employeeId)).toEqual({ from: '2026-11-17', to: '2026-11-20' });
	expect(await range(seller.employeeId)).toBeNull();
	const warehouse = await fixture.employee({ roles: ['WAREHOUSE'] });
	expect(
		await statusOf(getStatementOpeningRange(db, { employee_id: driver.employeeId }, warehouse))
	).toBe(403);
});

test("a Total that closed at $0 on a day only the drawer's back-dated refund of their deposit touched counts as a zero", async () => {
	vi.setSystemTime(new Date('2026-12-11T17:00:00Z'));
	const manager = await theManager();
	const orderId = await onTheRoad({ deposit_amount: 300000 });
	const deposit = { concept: 'SECURITY_DEPOSIT', amount: '300.000', movement_date: '2026-12-08' };
	await collect(driver, orderId, deposit);
	const handover = { amount: '0', handover_date: '2026-12-10' };
	expect(await receive({ receiver: manager, giver: driver }, handover)).toMatchObject({ ok: true });
	await collect(driver, await onTheRoad(), { movement_date: '2026-12-10' });
	await fixture.advanceTo(orderId, 'OUT_FOR_PICKUP');
	await collect(MANAGER, orderId, {
		concept: 'DEPOSIT_REFUND',
		amount: '300.000',
		movement_date: '2026-12-09'
	});
	expect(await openingRange(driver)).toEqual({ from: '2026-12-10', to: '2026-12-11' });
});

// The entrega form's read, for `giver` with the range in `range`, by the manager unless told.
async function handoverForm(
	giver: Actor,
	range: { from?: string; to?: string } = {},
	actor: Actor = MANAGER
) {
	const form = await getHandoverForm(
		db,
		{ employee_id: String(giver.employeeId), ...range },
		actor
	);
	return form.giver;
}

// Today, in these tests, is Friday 2026-11-20: Monday is the 16th, Tuesday the 17th.
test("the range's cash nets what was handed in within it: the default range starts on the last entrega's day", async () => {
	const orderId = await onTheRoad();
	await collect(driver, orderId, { movement_date: '2026-11-16', amount: '200.000' });
	await addHandover({ person: driver, amount: 150000, date: '2026-11-16' });
	await collect(driver, orderId, { movement_date: '2026-11-17', amount: '100.000' });
	expect(await handoverForm(driver)).toMatchObject({
		pending: 150000,
		range: { from: '2026-11-16', to: '2026-11-20' },
		rangeCash: 150000,
		startingAmount: 150000
	});
	const mondayToTuesday = { from: '2026-11-16', to: '2026-11-17' };
	expect(await handoverForm(driver, mondayToTuesday)).toMatchObject({ rangeCash: 150000 });
	const tuesday = { from: '2026-11-17', to: '2026-11-17' };
	expect(await handoverForm(driver, tuesday)).toMatchObject({
		range: tuesday,
		rangeCash: 100000,
		startingAmount: 100000
	});
});

test('with no entrega given, the range starts where their statement opens; an unreadable date is ignored', async () => {
	await collect(driver, await onTheRoad(), { movement_date: '2026-11-10' });
	expect((await handoverForm(driver, { from: 'ayer', to: '' }))?.range).toEqual({
		from: '2026-11-10',
		to: '2026-11-20'
	});
});

test("an old shortfall shows in the all-time figure but not in a later range's", async () => {
	const orderId = await onTheRoad();
	await collect(driver, orderId, { movement_date: '2026-11-02' });
	await addHandover({ person: driver, amount: 600000, date: '2026-11-03' });
	await collect(driver, orderId, { movement_date: '2026-11-18', amount: '120.000' });
	expect(await handoverForm(driver, { from: '2026-11-18' })).toMatchObject({
		pending: 200000,
		rangeCash: 120000,
		startingAmount: 120000
	});
});

test("an expense lowers the range's cash; Monto never starts above what they hold nor below $0", async () => {
	await recordMovement(db, supplies({ movement_date: '2026-11-17' }), MANAGER);
	await collect(driver, await onTheRoad(), { movement_date: '2026-11-18', amount: '100.000' });
	await recordMovement(db, supplies({ movement_date: '2026-11-19' }), MANAGER);
	expect(await handoverForm(driver, { from: '2026-11-18' })).toMatchObject({
		pending: -70000,
		rangeCash: 15000,
		startingAmount: 0
	});
	expect(await handoverForm(driver, { from: '2026-11-18', to: '2026-11-18' })).toMatchObject({
		rangeCash: 100000,
		startingAmount: 0
	});
	await collect(driver, await onTheRoad(), { movement_date: '2026-11-20', amount: '85.000' });
	expect(await handoverForm(driver, { from: '2026-11-18', to: '2026-11-18' })).toMatchObject({
		pending: 15000,
		rangeCash: 100000,
		startingAmount: 15000
	});
});

test('every held deposit is listed; only one collected in the range is flagged', async () => {
	vi.setSystemTime(new Date('2026-12-10T17:00:00Z'));
	const older = await depositCollected(driver);
	const newer = await onTheRoad({ deposit_amount: 200000 });
	const deposit = { concept: 'SECURITY_DEPOSIT', amount: '200.000', movement_date: '2026-12-09' };
	await collect(driver, newer, deposit);
	expect(await handoverForm(driver, { from: '2026-12-08' })).toMatchObject({
		pending: 0,
		depositsHeld: 500000,
		deposits: [
			{ orderId: older, amount: 300000, isInRange: false },
			{ orderId: newer, amount: 200000, isInRange: true }
		],
		rangeCash: 0,
		rangeDeposits: 200000
	});
});

test('a deposit received in an entrega in the range is flagged for the receiver', async () => {
	vi.setSystemTime(new Date('2026-12-10T17:00:00Z'));
	const seller = await fixture.employee({ roles: ['SALES'], full_name: 'Ana Restrepo' });
	const orderId = await depositCollected(driver);
	await receive({ receiver: seller, giver: driver });
	expect(await handoverForm(seller, { from: DEPOSITS_CUTOVER })).toMatchObject({
		deposits: [{ orderId, isInRange: true }],
		rangeDeposits: 300000
	});
	expect(await handoverForm(seller, { from: '2026-12-08' })).toMatchObject({
		deposits: [{ orderId, isInRange: false }],
		rangeDeposits: 0
	});
});

test('a Sales rep gets no «A» choices; a manager gets them, starting on themselves when on payroll', async () => {
	const seller = await fixture.employee({ roles: ['SALES'], full_name: 'Ana Restrepo' });
	const manager = await theManager();
	await collect(driver, await onTheRoad());
	expect(await getHandoverForm(db, {}, seller)).toMatchObject({
		receivers: null,
		defaultReceiver: null,
		giver: { employeeId: driver.employeeId }
	});
	expect(await getHandoverForm(db, {}, manager)).toMatchObject({
		receivers: [
			{ employeeId: seller.employeeId, name: 'Ana Restrepo' },
			{ employeeId: manager.employeeId, name: 'Gloria Cárdenas' }
		],
		defaultReceiver: manager.employeeId
	});
	expect(await getHandoverForm(db, {}, ADMIN)).toMatchObject({ defaultReceiver: null });
});

test("a giver who isn't a «De» choice starts the form on the first one; with none, there is no giver", async () => {
	const seller = await fixture.employee({ roles: ['SALES'], full_name: 'Ana Restrepo' });
	expect(await getHandoverForm(db, {}, MANAGER)).toMatchObject({ givers: [], giver: null });
	await collect(driver, await onTheRoad());
	expect(await handoverForm(seller)).toMatchObject({ employeeId: driver.employeeId });
});
