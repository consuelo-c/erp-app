import { isHttpError } from '@sveltejs/kit';
import type { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { actorWith, ADMIN, createFixture, DRIVER, MANAGER, SALES, payPayroll } from '../db/fixture';
import { updateEmployee } from './employees';
import { annulPayment, openWeek } from './payroll';
import {
	hasActiveCashEnvelope,
	hasCashEnvelope,
	getCashBook,
	getMovement,
	getReceipt,
	movementSchema,
	movementStatements,
	recordMovement,
	recordOffset,
	editMovement,
	getOffsetOriginal,
	linkedOutflowStatements,
	type Movement
} from './cash';
import { reportIncident } from './incidents';
import { addNote } from './notes';
import { cancelOrder } from './orders';
import { recordReceivablePayment } from './receivables';

let db: D1Database;
let database: DatabaseSync;
let fixture: ReturnType<typeof createFixture>;

beforeEach(() => {
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime(new Date('2026-10-21T17:00:00Z'));
	fixture = createFixture();
	({ db, database } = fixture);
});

afterEach(() => {
	vi.useRealTimers();
});

const expense: Movement = {
	concept: 'OTHER_EXPENSE',
	payment_method: 'CASH',
	amount: -45000,
	movement_date: '2026-10-17',
	entity_type: null,
	entity_id: null,
	attributes: { description: 'Compra de jabón y desinfectante' }
};

const income: Movement = {
	...expense,
	concept: 'OTHER_INCOME',
	amount: 120000,
	attributes: { description: 'Venta de manteles usados' }
};

async function record(movement: Movement): Promise<void> {
	await db.batch(movementStatements(db, MANAGER, movement));
}

function receiptNumbers() {
	return database
		.prepare('select amount, receipt_number from cash_movements order by id')
		.all()
		.map((row) => ({ ...row }));
}

test('inflows and outflows are numbered apart: egreso 1, recibo 1, egreso 2', async () => {
	await record(expense);
	await record(income);
	await record(expense);
	expect(receiptNumbers()).toEqual([
		{ amount: -45000, receipt_number: 1 },
		{ amount: 120000, receipt_number: 1 },
		{ amount: -45000, receipt_number: 2 }
	]);
});

test('an offsetting movement takes the next number of its own sign; the original keeps its own', async () => {
	await record(expense);
	await record(income);
	const correction = 'Corrige el comprobante de egreso # 0001';
	await record({
		...expense,
		amount: 45000,
		reverses_id: 1,
		attributes: { description: correction }
	});
	expect(receiptNumbers()).toEqual([
		{ amount: -45000, receipt_number: 1 },
		{ amount: 120000, receipt_number: 1 },
		{ amount: 45000, receipt_number: 2 }
	]);
});

test('each movement writes its CREATED event, pointing at its row', async () => {
	await record(expense);
	await record(income);
	const events = database
		.prepare(
			"select entity_type, entity_id, action from events where entity_type = 'CASH_MOVEMENT'"
		)
		.all()
		.map((row) => ({ ...row }));
	expect(events).toEqual([
		{ entity_type: 'CASH_MOVEMENT', entity_id: 1, action: 'CREATED' },
		{ entity_type: 'CASH_MOVEMENT', entity_id: 2, action: 'CREATED' }
	]);
});

test('a standalone movement needs a description; a PAYROLL one does without', () => {
	for (const concept of ['OTHER_INCOME', 'OTHER_EXPENSE'] as const) {
		expect(movementSchema.safeParse({ ...expense, concept, attributes: {} }).success).toBe(false);
	}
	const payroll = { ...expense, concept: 'PAYROLL', entity_type: 'PAYROLL_RUN', entity_id: 1 };
	expect(movementSchema.safeParse({ ...payroll, attributes: {} }).success).toBe(true);
});

type Settlement = { employeeId: number; runId: number };

async function paidSettlement(fields: Record<string, string>, netPay: string): Promise<Settlement> {
	const { employeeId } = await fixture.employee({ roles: ['WAREHOUSE'], ...fields });
	const draft = (await openWeek(db, { employeeId, week: '2026-10-12' }, MANAGER))?.draft ?? null;
	if (null === draft) {
		throw new Error('No draft for week 42');
	}
	const noHours = draft.earnings.flatMap(({ concept, qty }) =>
		null === qty ? [] : [[concept, '0']]
	);
	const form = {
		employee_id: String(employeeId),
		period_start: '2026-10-12',
		week_number: '42',
		payment_date: '2026-10-17',
		...Object.fromEntries(noHours),
		NON_SALARY_BONUS: netPay,
		LOANS: '0',
		OTHER: '0',
		payment_method: 'TRANSFER',
		bank_account: 'Bancolombia 123'
	};
	const result = await payPayroll(db, form);
	if (!result.ok) {
		throw new Error(result.message);
	}
	const run = database.prepare('select id from payroll_runs where employee_id = ?').get(employeeId);
	return { employeeId: Number(employeeId), runId: Number(run?.id) };
}

async function seedBook(): Promise<void> {
	await record({ ...expense, payee: 'Almacén La Gloria', movement_date: '2026-10-03' });
	await record({ ...income, payee: 'Silvia Ruiz', movement_date: '2026-09-30' });
	await paidSettlement({ full_name: 'Ana Pérez' }, '480.000');
	await paidSettlement({ full_name: 'Jorge Salamanca' }, '390.000');
	const attributes = { description: 'Venta de sillas dadas de baja' };
	await record({ ...income, movement_date: '2026-10-10', attributes });
}

async function bookIds(filters: Record<string, string> = {}): Promise<number[]> {
	return (await getCashBook(db, filters, MANAGER)).entries.map((entry) => entry.id);
}

test("by default the book shows this month's movements, newest first, with link and who recorded them", async () => {
	await seedBook();
	const book = await getCashBook(db, {}, MANAGER);
	expect(book.filters).toMatchObject({ from: '2026-10-01', to: '2026-10-31' });
	expect(book.entries.map((entry) => entry.id)).toEqual([4, 3, 5, 1]);
	expect(book.entries[1]).toEqual({
		id: 3,
		movementDate: '2026-10-17',
		concept: 'PAYROLL',
		amount: -480000,
		method: 'TRANSFER',
		orderId: null,
		receivableId: null,
		weekNumber: 42,
		employeeName: 'Ana Pérez',
		payee: null,
		description: null,
		recordedBy: 'manager',
		recordedAt: expect.any(Number),
		receiptNumber: 2,
		hasNotes: false,
		recordedByName: 'manager',
		reversesReceipt: null,
		isReversed: false
	});
	expect(book.entries[3]).toMatchObject({
		payee: 'Almacén La Gloria',
		description: 'Compra de jabón y desinfectante',
		weekNumber: null,
		employeeName: null
	});
});

test('the book narrows by its period and by the payee or description', async () => {
	await seedBook();
	expect(await bookIds({ from: '2026-09-01', to: '2026-09-30' })).toEqual([2]);
	expect(await bookIds({ text: 'gloria' })).toEqual([1]);
	expect(await bookIds({ text: 'jabón' })).toEqual([1]);
	expect(await bookIds({ text: 'sillas' })).toEqual([5]);
	await addNote(db, { subject: 'CASH_MOVEMENT', id: 5, text: 'Pagó con jabón' }, MANAGER);
	expect(await bookIds({ text: 'jabón' })).toEqual([1]);
	expect(await bookIds({ text: '%' })).toEqual([]);
});

test('the method narrows the rows and the three totals, and an unknown method narrows nothing', async () => {
	await seedBook();
	const transfers = await getCashBook(db, { method: 'TRANSFER' }, MANAGER);
	expect(transfers.entries.map((entry) => entry.id)).toEqual([4, 3]);
	expect(transfers.totals).toEqual({ inflow: 0, outflow: 870000, net: -870000 });
	const cash = await getCashBook(db, { method: 'CASH' }, MANAGER);
	expect(cash.entries.map((entry) => entry.id)).toEqual([5, 1]);
	expect(cash.totals).toEqual({ inflow: 120000, outflow: 45000, net: 75000 });
	expect(await bookIds({ method: 'BOGUS' })).toEqual([4, 3, 5, 1]);
	expect(await bookIds({ method: '' })).toEqual([4, 3, 5, 1]);
});

test('a remembered filter the book no longer has narrows nothing', async () => {
	await seedBook();
	const stale = { direction: 'IN', employee: 'ana', order: '#1', min: '1' };
	expect(await bookIds(stale)).toEqual([4, 3, 5, 1]);
	expect((await getCashBook(db, stale, MANAGER)).filters).toEqual({
		from: '2026-10-01',
		to: '2026-10-31',
		concepts: [],
		page: 1
	});
});

async function installment(orderId: number, amount = '500.000'): Promise<void> {
	await fixture.payment(orderId, { payment_method: 'TRANSFER', amount });
}

test('an order movement links to its order', async () => {
	const orderId = await fixture.order();
	await record(income);
	await installment(orderId);
	const book = await getCashBook(db, {}, MANAGER);
	expect(book.entries).toMatchObject([{ id: 2, orderId, weekNumber: null }, { id: 1 }]);
	expect((await getMovement(db, 1, MANAGER))?.orderId).toBeNull();
});

test("SALES prints an order movement's receipt, never a standalone one's", async () => {
	const orderId = await fixture.order();
	await record(income);
	await installment(orderId);
	const actor = SALES;
	expect(await getReceipt(db, 2, actor)).toMatchObject({
		movement: { id: 2, orderId },
		payment: null
	});
	await expect(getReceipt(db, 1, actor)).rejects.toSatisfy((thrown) => isHttpError(thrown, 403));
	for (const role of ['WAREHOUSE', 'DRIVER'] as const) {
		await expect(getReceipt(db, 2, actorWith(role))).rejects.toSatisfy((thrown) =>
			isHttpError(thrown, 403)
		);
	}
});

test('a PAYROLL movement has no comprobante here: its slip in Nómina is the only receipt', async () => {
	const payroll = {
		concept: 'PAYROLL',
		payment_method: 'CASH',
		amount: -480000,
		movement_date: '2026-10-17',
		entity_type: 'PAYROLL_RUN',
		entity_id: 1,
		attributes: {}
	} as const;
	await db.batch(movementStatements(db, MANAGER, payroll));
	expect(await getReceipt(db, 1, MANAGER)).toBeNull();
	expect((await getMovement(db, 1, MANAGER))?.allows.print).toBe(
		'El comprobante de un pago de nómina es su colilla en Nómina.'
	);
});

test('a tampered filter is ignored, not an error', async () => {
	await seedBook();
	expect(await bookIds({ concepts: 'BOGUS', from: 'ayer' })).toEqual([4, 3, 5, 1]);
});

test('the three totals follow the filters, and net is in minus out', async () => {
	await seedBook();
	expect((await getCashBook(db, {}, MANAGER)).totals).toEqual({
		inflow: 120000,
		outflow: 915000,
		net: -795000
	});
	expect((await getCashBook(db, { concepts: 'PAYROLL' }, MANAGER)).totals).toEqual({
		inflow: 0,
		outflow: 870000,
		net: -870000
	});
	expect((await getCashBook(db, { text: 'nada así' }, MANAGER)).totals).toEqual({
		inflow: 0,
		outflow: 0,
		net: 0
	});
});

test('the book shows 20 movements a page, its count and totals covering the whole range', async () => {
	for (let day = 1; day <= 25; day++) {
		const movementDate = `2026-10-${String(day).padStart(2, '0')}`;
		await record({ ...(0 === day % 5 ? expense : income), movement_date: movementDate });
	}
	const first = await getCashBook(db, {}, MANAGER);
	const second = await getCashBook(db, { page: '2' }, MANAGER);
	expect(first.entries).toHaveLength(20);
	expect(first.entries[0]?.movementDate).toBe('2026-10-25');
	expect(second.entries.map((entry) => entry.movementDate)).toEqual([
		'2026-10-05',
		'2026-10-04',
		'2026-10-03',
		'2026-10-02',
		'2026-10-01'
	]);
	expect(first).toMatchObject({ total: 25, pageCount: 2, filters: { page: 1 } });
	expect(second).toMatchObject({ total: 25, pageCount: 2, filters: { page: 2 } });
	const whole = { inflow: 2400000, outflow: 225000, net: 2175000 };
	expect(first.totals).toEqual(whole);
	expect(second.totals).toEqual(whole);
	expect((await getCashBook(db, { page: '9' }, MANAGER)).filters.page).toBe(2);
});

test('SALES opens the cash book without its totals; the warehouse and the driver never open it', async () => {
	await seedBook();
	const book = await getCashBook(db, {}, SALES);
	expect(book.entries.map((entry) => entry.id)).toEqual([5, 1]);
	expect(book.totals).toBeNull();
	expect((await getCashBook(db, {}, ADMIN)).totals).not.toBeNull();
	for (const role of ['WAREHOUSE', 'DRIVER'] as const) {
		const actor = actorWith(role);
		await expect(getCashBook(db, {}, actor)).rejects.toSatisfy((thrown) =>
			isHttpError(thrown, 403)
		);
	}
});

test('SALES never reads a PAYROLL movement nor its offset, whatever the concept asked', async () => {
	await seedBook();
	const run = database.prepare('select entity_id from cash_movements where id = 3').get();
	await annulPayment(db, { liquidacion: run?.entity_id, reason: 'Pagada dos veces' }, MANAGER);
	expect((await getCashBook(db, {}, SALES)).entries.map((entry) => entry.id)).toEqual([5, 1]);
	const asked = await getCashBook(db, { concepts: 'PAYROLL' }, SALES);
	expect(asked.entries.map((entry) => entry.id)).toEqual([5, 1]);
	expect(asked.filters.concepts).toEqual([]);
	const manager = await getCashBook(db, { concepts: 'PAYROLL' }, MANAGER);
	expect(manager.entries.map((entry) => entry.id)).toEqual([6, 4, 3]);
	expect(manager.totals).toEqual({ inflow: 480000, outflow: 870000, net: -390000 });
	expect((await getCashBook(db, { concepts: 'PAYROLL' }, ADMIN)).entries).toHaveLength(3);
	expect(await getMovement(db, 3, SALES)).toBeNull();
	expect(await getMovement(db, 6, SALES)).toBeNull();
	expect(await getMovement(db, 5, SALES)).toMatchObject({ id: 5 });
	expect(await getMovement(db, 6, MANAGER)).toMatchObject({ id: 6, concept: 'PAYROLL' });
});

test("SALES opens a movement's detail, but edits, offsets and prints a standalone one's receipt only as the manager does", async () => {
	const orderId = await fixture.order();
	await record(income);
	await installment(orderId);
	expect((await getMovement(db, 1, SALES))?.allows).toEqual({
		edit: expect.any(String),
		offset: expect.any(String),
		print: expect.any(String)
	});
	expect((await getMovement(db, 2, SALES))?.allows).toMatchObject({ print: null });
	expect((await getMovement(db, 1, MANAGER))?.allows).toEqual({
		edit: null,
		offset: null,
		print: null
	});
	for (const role of ['WAREHOUSE', 'DRIVER'] as const) {
		await expect(getMovement(db, 1, actorWith(role))).rejects.toSatisfy((thrown) =>
			isHttpError(thrown, 403)
		);
	}
});

test("a movement's detail has what its receipt prints, plus who recorded it and when", async () => {
	const attributes = { description: 'Compra de jabón', bank_account: 'Nequi 300' };
	await record({ ...expense, payee: 'Almacén La Gloria', payment_method: 'TRANSFER', attributes });
	expect(await getMovement(db, 1, MANAGER)).toEqual({
		id: 1,
		movementDate: '2026-10-17',
		concept: 'OTHER_EXPENSE',
		amount: -45000,
		method: 'TRANSFER',
		otherMethod: null,
		orderId: null,
		receivableId: null,
		weekNumber: null,
		employeeName: null,
		payee: 'Almacén La Gloria',
		description: 'Compra de jabón',
		bankAccount: 'Nequi 300',
		allows: { edit: null, offset: null, print: null },
		lockedFields: {},
		edited: null,
		notes: [],
		recordedBy: 'manager',
		recordedAt: expect.any(Number),
		receiptNumber: 1,
		reverses: null,
		reversedBy: null,
		settlement: null,
		holderEmployeeId: null
	});
	expect(await getMovement(db, '1', MANAGER)).toMatchObject({ id: 1 });
	expect(await getMovement(db, 2, MANAGER)).toBeNull();
	expect(await getMovement(db, 'uno', MANAGER)).toBeNull();
});

test("a PAYROLL movement's detail names the week and the employee the settlement kept", async () => {
	const ana = { full_name: 'Ana Pérez', phone: '3106452118', document_id: '1036452118' };
	const { employeeId } = await paidSettlement(ana, '480.000');
	const renamed = { ...ana, id: String(employeeId), full_name: 'Ana Pérez Gómez' };
	const employment = { monthly_salary: '1.750.905', position: 'Bodega' };
	expect(await updateEmployee(db, { ...renamed, ...employment }, MANAGER)).toMatchObject({
		ok: true
	});
	expect(await getMovement(db, 1, MANAGER)).toMatchObject({
		weekNumber: 42,
		employeeName: 'Ana Pérez',
		payee: null,
		settlement: { runId: 1, employeeId, periodStart: '2026-10-12' }
	});
});

test('an offsetting movement names the one it corrects, and the corrected one names it', async () => {
	await record(income);
	await record(expense);
	await record({ ...expense, amount: 45000, reverses_id: 2 });
	expect(await getMovement(db, 2, MANAGER)).toMatchObject({
		reverses: null,
		reversedBy: { amount: 45000, receiptNumber: 2 }
	});
	expect(await getMovement(db, 3, MANAGER)).toMatchObject({
		reverses: { amount: -45000, receiptNumber: 1 },
		reversedBy: null
	});
	expect(await getMovement(db, 1, MANAGER)).toMatchObject({ reverses: null, reversedBy: null });
});

test("a movement's detail carries its notas, newest first; its receipt carries none", async () => {
	await record(expense);
	expect(await addNote(db, { subject: 'CASH_MOVEMENT', id: 1, text: 'Con IVA' }, MANAGER)).toEqual({
		ok: true,
		id: 1
	});
	expect((await getMovement(db, 1, MANAGER))?.notes).toEqual([
		{
			id: 1,
			text: 'Con IVA',
			author: 'manager',
			createdAt: expect.any(Number),
			editedAt: null,
			canChange: true
		}
	]);
	expect((await getReceipt(db, 1, MANAGER))?.movement).not.toHaveProperty('notes');
});

test("a movement's receipt carries the company's header from settings", async () => {
	await record(expense);
	expect(await getReceipt(db, 1, MANAGER)).toMatchObject({
		movement: { id: 1, receiptNumber: 1 },
		company: { COMPANY_NAME: 'Banquetes Consuelo C' }
	});
	expect(await getReceipt(db, 2, MANAGER)).toBeNull();
	const actor = SALES;
	await expect(getReceipt(db, 1, actor)).rejects.toSatisfy((thrown) => isHttpError(thrown, 403));
});

const typedExpense = {
	direction: 'OUT',
	description: 'Compra de jabón y desinfectante',
	payee: 'Almacén Éxito Laureles',
	payment_method: 'CASH',
	amount: '$48.500',
	movement_date: '2026-10-20',
	notes: ''
};

function storedMovement(id: number) {
	return { ...database.prepare('select * from cash_movements where id = ?').get(id) };
}

test('«Salida» saves an OTHER_EXPENSE with a negative amount, and «Entrada» an OTHER_INCOME', async () => {
	expect(await recordMovement(db, typedExpense, MANAGER)).toEqual({ ok: true, id: 1 });
	expect(storedMovement(1)).toMatchObject({
		concept: 'OTHER_EXPENSE',
		amount: -48500,
		payment_method: 'CASH',
		movement_date: '2026-10-20',
		payee: 'Almacén Éxito Laureles',
		entity_type: null,
		attributes: '{"description":"Compra de jabón y desinfectante"}',
		created_by: 'manager'
	});
	await recordMovement(db, { ...typedExpense, direction: 'IN', amount: '120000' }, MANAGER);
	expect(storedMovement(2)).toMatchObject({ concept: 'OTHER_INCOME', amount: 120000 });
});

test("Registrar's «Nota» is the movement's first nota, never its attributes; a blank one adds none", async () => {
	await recordMovement(db, { ...typedExpense, notes: '  Con IVA ' }, MANAGER);
	await recordMovement(db, typedExpense, MANAGER);
	expect(storedMovement(1).attributes).toBe('{"description":"Compra de jabón y desinfectante"}');
	expect((await getMovement(db, 1, MANAGER))?.notes).toMatchObject([{ text: 'Con IVA' }]);
	expect((await getMovement(db, 2, MANAGER))?.notes).toEqual([]);
});

test('saving fails without a description, a payee or a value greater than zero', async () => {
	const missing = { ...typedExpense, description: ' ', payee: '', amount: '0' };
	expect(await recordMovement(db, missing, MANAGER)).toMatchObject({
		ok: false,
		errors: {
			description: 'Escribe la descripción',
			payee: 'Escribe a quién se le pagó',
			amount: 'Escribe un valor mayor que cero'
		}
	});
	expect(storedMovement(1)).toEqual({});
});

test('«Fecha» is required; a Manager or Admin may post a future one', async () => {
	expect(await recordMovement(db, { ...typedExpense, movement_date: '' }, MANAGER)).toMatchObject({
		ok: false,
		errors: { movement_date: 'Escribe la fecha' }
	});
	const undated = { ...typedExpense, movement_date: undefined };
	expect(await recordMovement(db, undated, MANAGER)).toMatchObject({
		ok: false,
		errors: { movement_date: 'Escribe la fecha' }
	});
	expect(storedMovement(1)).toEqual({});
	const tomorrow = { ...typedExpense, movement_date: '2026-10-22' };
	expect(await recordMovement(db, tomorrow, ADMIN)).toEqual({ ok: true, id: 1 });
	const today = { ...typedExpense, movement_date: '2026-10-21' };
	expect(await recordMovement(db, today, MANAGER)).toEqual({ ok: true, id: 2 });
});

test('an offset refuses a missing «Fecha» and accepts a future one from a Manager', async () => {
	await recordMovement(db, typedExpense, MANAGER);
	expect(await recordOffset(db, { ...typedCorrection, movement_date: '' }, MANAGER)).toMatchObject({
		ok: false,
		errors: { movement_date: 'Escribe la fecha' }
	});
	expect(receiptNumbers()).toHaveLength(1);
	const tomorrow = { ...typedCorrection, movement_date: '2026-10-22' };
	expect(await recordOffset(db, tomorrow, MANAGER)).toMatchObject({ ok: true });
});

test('«Otro» needs which method, kept in attributes.other_method', async () => {
	const other = { ...typedExpense, payment_method: 'OTHER' };
	expect(await recordMovement(db, other, MANAGER)).toMatchObject({
		ok: false,
		errors: { other_method: 'Escribe el medio de pago' }
	});
	await recordMovement(db, { ...other, other_method: 'Nequi' }, MANAGER);
	expect(JSON.parse(String(storedMovement(1).attributes))).toMatchObject({ other_method: 'Nequi' });
});

test('a transfer out needs its account, a transfer in may name its bank, and both keep it', async () => {
	const transfer = { ...typedExpense, payment_method: 'TRANSFER' };
	expect(await recordMovement(db, transfer, MANAGER)).toMatchObject({
		ok: false,
		errors: { bank_account: 'Escribe la cuenta de destino' }
	});
	const account = 'Bancolombia ahorros 123-456789-01';
	await recordMovement(db, { ...transfer, bank_account: account }, MANAGER);
	await recordMovement(db, { ...transfer, direction: 'IN', bank_account: 'Davivienda' }, MANAGER);
	await recordMovement(db, { ...typedExpense, bank_account: account }, MANAGER);
	expect(await recordMovement(db, { ...transfer, direction: 'IN' }, MANAGER)).toMatchObject({
		ok: true
	});
	expect(JSON.parse(String(storedMovement(4).attributes))).not.toHaveProperty('bank_account');
	expect(JSON.parse(String(storedMovement(1).attributes))).toMatchObject({ bank_account: account });
	expect(JSON.parse(String(storedMovement(2).attributes))).toMatchObject({
		bank_account: 'Davivienda'
	});
	expect(JSON.parse(String(storedMovement(3).attributes))).not.toHaveProperty('bank_account');
});

test('only MANAGER and ADMIN record a movement, even calling the service directly', async () => {
	for (const role of ['SALES', 'WAREHOUSE', 'DRIVER'] as const) {
		const actor = actorWith(role);
		await expect(recordMovement(db, typedExpense, actor)).rejects.toSatisfy((thrown) =>
			isHttpError(thrown, 403)
		);
	}
	expect(storedMovement(1)).toEqual({});
});

const typedCorrection = {
	reverses_id: '1',
	description: 'Corrige el comprobante de egreso # 0001',
	payee: 'Almacén Éxito Laureles',
	payment_method: 'CASH',
	movement_date: '2026-10-21',
	notes: ''
};

test('a book row names its movimiento contrario and its corrected movement', async () => {
	await recordMovement(db, typedExpense, MANAGER);
	await recordMovement(db, typedExpense, MANAGER);
	await recordOffset(db, typedCorrection, MANAGER);
	const rows = (await getCashBook(db, {}, MANAGER)).entries;
	expect(
		rows.map(({ id, reversesReceipt, isReversed }) => ({ id, reversesReceipt, isReversed }))
	).toEqual([
		{ id: 3, reversesReceipt: 1, isReversed: false },
		{ id: 2, reversesReceipt: null, isReversed: false },
		{ id: 1, reversesReceipt: null, isReversed: true }
	]);
});

test('a book row says who recorded it: the contact name, «Sistema», or the username', async () => {
	const gloria = await fixture.employee({
		roles: ['MANAGER'],
		full_name: 'Gloria Patricia Arango'
	});
	await recordMovement(db, typedExpense, gloria);
	await recordMovement(db, typedExpense, { ...MANAGER, kind: 'system', username: 'system' });
	await recordMovement(db, typedExpense, MANAGER);
	const rows = (await getCashBook(db, {}, MANAGER)).entries;
	expect(rows.map((row) => row.recordedByName)).toEqual([
		'manager',
		'Sistema',
		'Gloria Patricia Arango'
	]);
});

test('an offset keeps the concept and link, flips the amount and points at the original', async () => {
	await recordMovement(db, typedExpense, MANAGER);
	const tampered = { ...typedCorrection, direction: 'OUT', amount: '1' };
	expect(await recordOffset(db, tampered, MANAGER)).toEqual({ ok: true, id: 2 });
	expect(storedMovement(2)).toMatchObject({
		concept: 'OTHER_EXPENSE',
		amount: 48500,
		entity_type: null,
		entity_id: null,
		payee: 'Almacén Éxito Laureles',
		movement_date: '2026-10-21',
		reverses_id: 1,
		receipt_number: 1,
		attributes: '{"description":"Corrige el comprobante de egreso # 0001"}'
	});
	expect(storedMovement(1)).toMatchObject({ amount: -48500, receipt_number: 1 });
});

test("a correction's «Nota» is its first nota", async () => {
	await recordMovement(db, typedExpense, MANAGER);
	await recordOffset(db, { ...typedCorrection, notes: 'El valor era otro' }, MANAGER);
	expect(JSON.parse(String(storedMovement(2).attributes))).not.toHaveProperty('notes');
	expect((await getMovement(db, 2, MANAGER))?.notes).toMatchObject([{ text: 'El valor era otro' }]);
	expect((await getMovement(db, 1, MANAGER))?.notes).toEqual([]);
});

test('a movement is offset once, and a correction never', async () => {
	await recordMovement(db, typedExpense, MANAGER);
	await recordOffset(db, typedCorrection, MANAGER);
	expect(await recordOffset(db, typedCorrection, MANAGER)).toMatchObject({
		ok: false,
		message: 'Ese movimiento ya tiene su movimiento contrario.'
	});
	expect(await recordOffset(db, { ...typedCorrection, reverses_id: '2' }, MANAGER)).toMatchObject({
		ok: false
	});
	expect(await recordOffset(db, { ...typedCorrection, reverses_id: '9' }, MANAGER)).toMatchObject({
		ok: false,
		message: 'Ese movimiento no existe.'
	});
	expect(receiptNumbers()).toHaveLength(2);
	expect(await getOffsetOriginal(db, 1, MANAGER)).toEqual({
		ok: false,
		message: 'Ese movimiento ya tiene su movimiento contrario.',
		errors: {}
	});
	expect(await getOffsetOriginal(db, 2, MANAGER)).toMatchObject({
		ok: false,
		message: expect.stringMatching(/^Un movimiento contrario no se corrige/)
	});
	expect(await getOffsetOriginal(db, 9, MANAGER)).toBeNull();
});

test('a PAYROLL movement is never offset in Caja: it is annulled from its liquidación', async () => {
	await paidSettlement({ full_name: 'Ana Pérez' }, '480.000');
	const correction = {
		reverses_id: '1',
		payment_method: 'TRANSFER',
		bank_account: 'Bancolombia',
		movement_date: '2026-10-21'
	};
	const refusal = {
		ok: false,
		message: 'Un pago de nómina se anula desde su liquidación'
	};
	expect(await recordOffset(db, correction, MANAGER)).toMatchObject(refusal);
	expect(await getOffsetOriginal(db, 1, MANAGER)).toMatchObject(refusal);
	expect((await getMovement(db, 1, MANAGER))?.allows.offset).toBe(refusal.message);
	expect(database.prepare('select count(*) as total from cash_movements').get()).toEqual({
		total: 1
	});
});

test('an original and its correction net to zero, both under their concept', async () => {
	await recordMovement(db, typedExpense, MANAGER);
	await recordOffset(db, typedCorrection, MANAGER);
	const filters = { from: '2026-10-01', to: '2026-10-31', concepts: ['OTHER_EXPENSE'] };
	const { entries, totals } = await getCashBook(db, filters, MANAGER);
	expect(entries).toHaveLength(2);
	expect(totals).toEqual({ inflow: 48500, outflow: 48500, net: 0 });
});

test('only MANAGER and ADMIN record an offsetting movement', async () => {
	await recordMovement(db, typedExpense, MANAGER);
	const actor = SALES;
	await expect(recordOffset(db, typedCorrection, actor)).rejects.toSatisfy((thrown) =>
		isHttpError(thrown, 403)
	);
});

const EXPENSE_CONCEPTS = [
	'TRANSPORT_EXPENSE',
	'SUPPLIES_EXPENSE',
	'RENT',
	'OTHER_EXPENSE'
] as const;

test('«Salida» saves the expense concept it picks, each with its description', async () => {
	for (const [index, concept] of EXPENSE_CONCEPTS.entries()) {
		expect(await recordMovement(db, { ...typedExpense, concept }, MANAGER)).toEqual({
			ok: true,
			id: index + 1
		});
		expect(storedMovement(index + 1)).toMatchObject({
			concept,
			amount: -48500,
			attributes: '{"description":"Compra de jabón y desinfectante"}'
		});
	}
});

test('every expense concept refuses a «Salida» without a description', async () => {
	for (const concept of EXPENSE_CONCEPTS) {
		expect(
			await recordMovement(db, { ...typedExpense, concept, description: '' }, MANAGER)
		).toMatchObject({ ok: false, errors: { description: 'Escribe la descripción' } });
		expect(movementSchema.safeParse({ ...expense, concept, attributes: {} }).success).toBe(false);
	}
	expect(storedMovement(1)).toEqual({});
});

test('«Entrada» stays an OTHER_INCOME and never takes an expense concept', async () => {
	const entry = { ...typedExpense, direction: 'IN' };
	for (const concept of ['RENT', 'SUPPLIES_EXPENSE', 'DAMAGE_CHARGE', 'OTHER_EXPENSE']) {
		expect(await recordMovement(db, { ...entry, concept }, MANAGER)).toMatchObject({
			ok: false,
			errors: { concept: expect.any(String) }
		});
	}
	expect(
		await recordMovement(db, { ...typedExpense, concept: 'INSTALLMENT' }, MANAGER)
	).toMatchObject({ ok: false, errors: { concept: expect.any(String) } });
	expect(storedMovement(1)).toEqual({});
	await recordMovement(db, { ...entry, concept: 'OTHER_INCOME' }, MANAGER);
	expect(storedMovement(1)).toMatchObject({ concept: 'OTHER_INCOME', amount: 48500 });
});

test('a new expense concept is offset like OTHER_EXPENSE: same concept, its sign flipped', async () => {
	await recordMovement(db, { ...typedExpense, concept: 'RENT' }, MANAGER);
	expect(await recordOffset(db, typedCorrection, MANAGER)).toMatchObject({ ok: true });
	expect(storedMovement(2)).toMatchObject({ concept: 'RENT', amount: 48500, reverses_id: 1 });
});

test('a DAMAGE_CHARGE needs an order and is money in, unless it offsets one', async () => {
	const charge: Movement = {
		concept: 'DAMAGE_CHARGE',
		payment_method: 'TRANSFER',
		amount: 500000,
		movement_date: '2026-10-17',
		entity_type: 'ORDER',
		entity_id: await fixture.order(),
		attributes: { description: 'Dos copas rotas' }
	};
	await record(charge);
	await record({ ...charge, amount: -500000, reverses_id: 1 });
	const refused: Movement[] = [
		{ ...charge, amount: -500000 },
		{ ...charge, entity_type: null, entity_id: null },
		{ ...charge, entity_type: 'RECEIVABLE' }
	];
	for (const movement of refused) {
		await expect(record(movement)).rejects.toThrow(/CHECK/);
	}
	expect(receiptNumbers()).toHaveLength(2);
});

test('the concept filter takes several concepts at once', async () => {
	await recordMovement(db, { ...typedExpense, concept: 'RENT' }, MANAGER);
	await recordMovement(db, { ...typedExpense, concept: 'SUPPLIES_EXPENSE' }, MANAGER);
	await recordMovement(db, { ...typedExpense, concept: 'TRANSPORT_EXPENSE' }, MANAGER);
	await record({ ...expense, movement_date: '2026-10-20' });
	const filters = { from: '2026-10-01', to: '2026-10-31' };
	const book = await getCashBook(
		db,
		{ ...filters, concepts: ['RENT', 'TRANSPORT_EXPENSE', 'BOGUS'] },
		MANAGER
	);
	expect(book.filters.concepts).toEqual(['TRANSPORT_EXPENSE', 'RENT']);
	expect(book.entries.map((entry) => entry.id)).toEqual([3, 1]);
	expect(book.totals).toEqual({ inflow: 0, outflow: 97000, net: -97000 });
	const one = await getCashBook(db, { ...filters, concepts: 'OTHER_EXPENSE' }, MANAGER);
	expect(one.entries.map((entry) => entry.id)).toEqual([4]);
	const none = await getCashBook(db, { ...filters, concepts: [] }, MANAGER);
	expect(none.filters.concepts).toEqual([]);
	expect(none.entries).toHaveLength(4);
});

test('«Pagado por» puts a cash «Salida» on the employee who paid it, out of their Efectivo por entregar', async () => {
	const driver = await fixture.employee({ roles: ['DRIVER'] });
	const paidBy = String(driver.employeeId);
	const paid = { ...typedExpense, concept: 'SUPPLIES_EXPENSE', paid_by_employee_id: paidBy };
	expect(await recordMovement(db, paid, MANAGER)).toEqual({ ok: true, id: 1 });
	expect(JSON.parse(String(storedMovement(1).attributes))).toEqual({
		description: 'Compra de jabón y desinfectante',
		paid_by_employee_id: driver.employeeId,
		holder_employee_id: driver.employeeId
	});
	expect(await recordMovement(db, { ...typedExpense, paid_by_employee_id: '' }, MANAGER)).toEqual({
		ok: true,
		id: 2
	});
	expect(JSON.parse(String(storedMovement(2).attributes))).toEqual({
		description: 'Compra de jabón y desinfectante'
	});
});

test("a movement is on its recorder's employee's tab, an offset on its original's, a login with no employee's on none", async () => {
	const manager = await fixture.employee({ roles: ['MANAGER'] });
	const driver = await fixture.employee({ roles: ['DRIVER'] });
	await recordMovement(db, typedExpense, manager);
	const paid = { ...typedExpense, paid_by_employee_id: String(driver.employeeId) };
	await recordMovement(db, paid, MANAGER);
	const offset = {
		reverses_id: '2',
		description: 'Corrige el comprobante de egreso # 0002',
		payee: 'Almacén Éxito Laureles',
		payment_method: 'CASH',
		movement_date: '2026-10-17'
	};
	expect(await recordOffset(db, offset, manager)).toMatchObject({ ok: true, id: 3 });
	await recordMovement(db, typedExpense, MANAGER);
	const holders = [1, 2, 3, 4].map(
		(id) => JSON.parse(String(storedMovement(id).attributes)).holder_employee_id
	);
	expect(holders).toEqual([manager.employeeId, driver.employeeId, driver.employeeId, undefined]);
});

test('«Pagado por» is refused on a transfer or an «Entrada», for the drawer and for an unknown employee', async () => {
	const driver = String((await fixture.employee({ roles: ['DRIVER'] })).employeeId);
	const manager = String((await fixture.employee({ roles: ['MANAGER'] })).employeeId);
	const warehouse = String((await fixture.employee({ roles: ['WAREHOUSE'] })).employeeId);
	const account = 'Bancolombia ahorros 123-456789-01';
	const paidBy = (employee: string) => ({ ...typedExpense, paid_by_employee_id: employee });
	const refused = [
		{ ...paidBy(driver), payment_method: 'TRANSFER', bank_account: account },
		{ ...paidBy(driver), payment_method: 'OTHER', other_method: 'Nequi' },
		{ ...paidBy(driver), direction: 'IN' },
		paidBy(manager),
		paidBy(warehouse),
		paidBy('999')
	];
	for (const input of refused) {
		expect(await recordMovement(db, input, MANAGER)).toMatchObject({
			ok: false,
			errors: { paid_by_employee_id: expect.any(String) }
		});
	}
	expect(storedMovement(1)).toEqual({});
});

const typedEdit = {
	id: '1',
	payment_method: 'CASH',
	amount: '48.500',
	movement_date: '2026-10-20',
	description: 'Compra de jabón y desinfectante',
	payee: 'Almacén Éxito Laureles',
	reason: 'El valor se digitó sin ceros'
};

function movementEvents(id: number) {
	return database
		.prepare(
			"select action, actor_username, before, after from events where entity_type = 'CASH_MOVEMENT' and entity_id = ? order by id"
		)
		.all(id)
		.map((row) => ({ ...row }));
}

test('an edit changes «Fecha» and the amount in place, keeping its sign, receipt number and links', async () => {
	await recordMovement(db, { ...typedExpense, amount: '485' }, MANAGER);
	const edit = { ...typedEdit, amount: '$48.500', movement_date: '2026-10-18' };
	expect(await editMovement(db, edit, MANAGER)).toEqual({ ok: true, id: 1 });
	expect(storedMovement(1)).toMatchObject({
		concept: 'OTHER_EXPENSE',
		amount: -48500,
		movement_date: '2026-10-18',
		receipt_number: 1,
		reverses_id: null,
		entity_type: null,
		updated_by: 'manager'
	});
	expect(movementEvents(1)).toEqual([
		expect.objectContaining({ action: 'CREATED' }),
		{
			action: 'EDITED',
			actor_username: 'manager',
			before: '{"movement_date":"2026-10-20","amount":-485}',
			after: '{"movement_date":"2026-10-18","amount":-48500}'
		}
	]);
	expect((await getReceipt(db, 1, MANAGER))?.movement).toMatchObject({
		amount: -48500,
		movementDate: '2026-10-18',
		receiptNumber: 1
	});
});

test('an edit changes the method with its account, the description and the payee; the «Motivo» is a nota', async () => {
	await recordMovement(db, typedExpense, MANAGER);
	const edit = {
		...typedEdit,
		payment_method: 'TRANSFER',
		bank_account: 'Bancolombia ahorros 123',
		description: 'Jabón y desinfectante',
		payee: 'Almacén La Gloria',
		reason: '  Se pagó por transferencia '
	};
	expect(await editMovement(db, edit, ADMIN)).toEqual({ ok: true, id: 1 });
	expect(storedMovement(1)).toMatchObject({
		payment_method: 'TRANSFER',
		payee: 'Almacén La Gloria',
		attributes: '{"description":"Jabón y desinfectante","bank_account":"Bancolombia ahorros 123"}'
	});
	expect(movementEvents(1)[1]).toEqual({
		action: 'EDITED',
		actor_username: 'admin',
		before: JSON.stringify({
			payment_method: 'CASH',
			payee: 'Almacén Éxito Laureles',
			'attributes.description': 'Compra de jabón y desinfectante',
			'attributes.bank_account': null
		}),
		after: JSON.stringify({
			payment_method: 'TRANSFER',
			payee: 'Almacén La Gloria',
			'attributes.description': 'Jabón y desinfectante',
			'attributes.bank_account': 'Bancolombia ahorros 123'
		})
	});
	expect((await getMovement(db, 1, MANAGER))?.notes).toMatchObject([
		{ text: 'Se pagó por transferencia', author: 'admin' }
	]);
});

test('an edit is refused without a «Motivo», with a missing «Fecha», on a missing movement or changing nothing', async () => {
	await recordMovement(db, typedExpense, MANAGER);
	const changed = { ...typedEdit, amount: '50.000' };
	for (const reason of [undefined, '  ']) {
		expect(await editMovement(db, { ...changed, reason }, MANAGER)).toMatchObject({
			ok: false,
			errors: { reason: 'Escribe el motivo' }
		});
	}
	expect(await editMovement(db, { ...changed, movement_date: '' }, MANAGER)).toMatchObject({
		ok: false,
		errors: { movement_date: 'Escribe la fecha' }
	});
	expect(await editMovement(db, { ...changed, id: '9' }, MANAGER)).toMatchObject({
		ok: false,
		message: 'Ese movimiento no existe.'
	});
	expect(await editMovement(db, typedEdit, MANAGER)).toMatchObject({
		ok: false,
		message: 'No cambiaste ningún campo.'
	});
	expect(storedMovement(1)).toMatchObject({ amount: -48500, movement_date: '2026-10-20' });
	expect(movementEvents(1)).toHaveLength(1);
	expect((await getMovement(db, 1, MANAGER))?.notes).toEqual([]);
});

test('only MANAGER and ADMIN edit a movement, even calling the service directly', async () => {
	await recordMovement(db, typedExpense, MANAGER);
	for (const role of ['SALES', 'WAREHOUSE', 'DRIVER'] as const) {
		const forged = editMovement(db, { ...typedEdit, amount: '1' }, actorWith(role));
		await expect(forged).rejects.toSatisfy((thrown) => isHttpError(thrown, 403));
	}
	expect(storedMovement(1)).toMatchObject({ amount: -48500 });
});

test('an income keeps its sign, and a typed sign never flips it', async () => {
	await recordMovement(db, { ...typedExpense, direction: 'IN', amount: '100' }, MANAGER);
	const edit = { ...typedEdit, amount: '-10.000', direction: 'OUT', concept: 'RENT' };
	expect(await editMovement(db, edit, MANAGER)).toEqual({ ok: true, id: 1 });
	expect(storedMovement(1)).toMatchObject({ concept: 'OTHER_INCOME', amount: 10000 });
});

test('a correction, and an original with one, take only description and payee', async () => {
	await recordMovement(db, typedExpense, MANAGER);
	await recordOffset(db, typedCorrection, MANAGER);
	const offsetEdit = {
		...typedEdit,
		id: '2',
		description: 'Corrige el egreso 1',
		amount: '48.500',
		movement_date: '2026-10-21'
	};
	for (const [field, value] of [
		['amount', '50.000'],
		['movement_date', '2026-10-19'],
		['payment_method', 'TRANSFER']
	]) {
		const refused = await editMovement(
			db,
			{ ...offsetEdit, [field]: value, bank_account: 'Nequi' },
			MANAGER
		);
		expect(refused).toMatchObject({
			ok: false,
			errors: { [field]: expect.stringMatching(/^Es un movimiento contrario/) }
		});
		const original = { ...typedEdit, [field]: value, bank_account: 'Nequi' };
		expect(await editMovement(db, original, MANAGER)).toMatchObject({
			ok: false,
			errors: { [field]: expect.stringMatching(/^Ya tiene su movimiento contrario/) }
		});
	}
	const textOnly = {
		id: '2',
		description: 'Corrige el comprobante 1',
		payee: 'Almacén Éxito',
		reason: 'Nombre'
	};
	expect(await editMovement(db, textOnly, MANAGER)).toEqual({ ok: true, id: 2 });
	expect(storedMovement(2)).toMatchObject({
		amount: 48500,
		payee: 'Almacén Éxito',
		movement_date: '2026-10-21'
	});
	expect((await getMovement(db, 2, MANAGER))?.description).toBe('Corrige el comprobante 1');
});

test("an order's payment keeps its concept, link and attributes when its amount and method are fixed", async () => {
	const orderId = await fixture.order();
	const paid = await fixture.payment(orderId, { amount: '10.000' });
	const before = storedMovement(paid);
	const edit = {
		id: String(paid),
		payment_method: 'OTHER',
		other_method: 'Nequi',
		amount: '9.000',
		movement_date: String(before.movement_date),
		payee: String(before.payee),
		reason: 'Eran nueve mil'
	};
	expect(await editMovement(db, edit, MANAGER)).toEqual({ ok: true, id: paid });
	expect(storedMovement(paid)).toMatchObject({
		concept: 'INSTALLMENT',
		amount: 9000,
		payment_method: 'OTHER',
		entity_type: 'ORDER',
		entity_id: orderId,
		receipt_number: before.receipt_number,
		attributes: JSON.stringify({ ...JSON.parse(String(before.attributes)), other_method: 'Nequi' })
	});
});

test("a deposit return's transfer is fixed with no account; another payment out's still needs one", async () => {
	const orderId = await fixture.order();
	await fixture.payment(orderId, { concept: 'SECURITY_DEPOSIT', amount: '20.000' });
	const editTo = async (concept: string) => {
		const id = await fixture.payment(orderId, { concept, amount: '10.000' });
		const { movement_date, payee } = storedMovement(id);
		return editMovement(
			db,
			{
				id: String(id),
				payment_method: 'TRANSFER',
				bank_account: '',
				amount: '10.000',
				movement_date: String(movement_date),
				payee: String(payee),
				reason: 'Fue por transferencia'
			},
			MANAGER
		);
	};
	expect(await editTo('DEPOSIT_REFUND')).toMatchObject({ ok: true });
	expect(await editTo('INSTALLMENT_REFUND')).toMatchObject({
		ok: false,
		errors: { bank_account: 'Escribe la cuenta de destino' }
	});
});

test("a movement's detail says who may edit it, what an edit can't change and who edited it last", async () => {
	await recordMovement(db, typedExpense, MANAGER);
	expect(await getMovement(db, 1, MANAGER)).toMatchObject({
		allows: { edit: null },
		lockedFields: {},
		edited: null
	});
	await editMovement(db, { ...typedEdit, amount: '50.000' }, MANAGER);
	vi.setSystemTime(new Date('2026-10-21T18:00:00Z'));
	await editMovement(db, { ...typedEdit, amount: '49.000' }, ADMIN);
	expect((await getMovement(db, 1, MANAGER))?.edited).toEqual({
		by: 'admin',
		at: Date.parse('2026-10-21T18:00:00Z') / 1000
	});
	await recordOffset(db, typedCorrection, MANAGER);
	const locked = {
		movement_date: expect.stringMatching(/^Ya tiene su movimiento contrario/),
		payment_method: expect.stringMatching(/^Ya tiene su movimiento contrario/),
		amount: expect.stringMatching(/^Ya tiene su movimiento contrario/)
	};
	expect(await getMovement(db, 1, ADMIN)).toMatchObject({
		allows: { edit: null, offset: 'Ese movimiento ya tiene su movimiento contrario.' },
		lockedFields: locked
	});
	expect((await getMovement(db, 2, ADMIN))?.allows.offset).toMatch(/^Un movimiento contrario/);
	expect((await getMovement(db, 2, MANAGER))?.lockedFields).toMatchObject({
		amount: expect.stringMatching(/^Es un movimiento contrario/)
	});
	expect((await getMovement(db, 2, MANAGER))?.edited).toBeNull();
});

test("a PAYROLL payment's amount and date and a cuenta de cobro payment's amounts are locked; the method isn't", async () => {
	const { runId } = await paidSettlement({ full_name: 'Ana Pérez' }, '480.000');
	const payroll = Number(
		database.prepare('select id from cash_movements where entity_id = ?').get(runId)?.id
	);
	const payrollEdit = {
		id: String(payroll),
		payment_method: 'TRANSFER',
		bank_account: 'Bancolombia 123',
		amount: '480.000',
		movement_date: '2026-10-17',
		reason: 'Se pagó el 16'
	};
	expect(await editMovement(db, { ...payrollEdit, amount: '48.000' }, MANAGER)).toMatchObject({
		ok: false,
		errors: { amount: expect.stringMatching(/^Un pago de nómina/) }
	});
	expect((await getMovement(db, payroll, MANAGER))?.lockedFields).toEqual({
		amount: expect.stringMatching(/«Anular pago»/),
		movement_date: expect.stringMatching(/«Anular pago»/)
	});
	const dated = { ...payrollEdit, movement_date: '2026-10-16' };
	expect(await editMovement(db, dated, MANAGER)).toMatchObject({
		ok: false,
		errors: { movement_date: expect.stringMatching(/«Anular pago»/) }
	});
	const method = { ...payrollEdit, payment_method: 'CASH' };
	expect(await editMovement(db, method, MANAGER)).toEqual({ ok: true, id: payroll });

	const client = await fixture.contact();
	const line = async () => [{ product_id: await fixture.product(), qty: 1, unit_price: 300_000 }];
	const first = await fixture.order({ client_id: client, order_items: await line() });
	const second = await fixture.order({ client_id: client, order_items: await line() });
	const receivableId = await fixture.receivable([first, second]);
	const payment = {
		id: String(receivableId),
		payment_method: 'CASH',
		amount: '600.000',
		movement_date: '2026-10-20'
	};
	expect(await recordReceivablePayment(db, payment, MANAGER)).toMatchObject({ ok: true });
	const share = Number(
		database.prepare('select id from cash_movements where entity_id = ?').get(first)?.id
	);
	const shareEdit = {
		id: String(share),
		payment_method: 'CASH',
		movement_date: '2026-10-20',
		reason: 'Fue un error'
	};
	expect(await editMovement(db, { ...shareEdit, amount: '250.000' }, MANAGER)).toMatchObject({
		ok: false,
		errors: { amount: expect.stringMatching(/^Un pago de cuenta de cobro/) }
	});
	expect((await getMovement(db, share, MANAGER))?.lockedFields).toEqual({
		amount: expect.stringMatching(/^Un pago de cuenta de cobro/)
	});
	const transfer = { ...shareEdit, payment_method: 'TRANSFER' };
	expect(await editMovement(db, transfer, MANAGER)).toEqual({ ok: true, id: share });
	expect(storedMovement(share)).toMatchObject({ amount: 300000, payment_method: 'TRANSFER' });
});

test("an order movement's new amount is held to its concept's limit in the money statement, its own amount taken out, with Pago's message", async () => {
	const line = [{ product_id: await fixture.product(), qty: 1, unit_price: 100_000 }];
	const orderId = await fixture.order({ order_items: line });
	await fixture.payment(orderId, { amount: '60.000' });
	const paid = await fixture.payment(orderId, { amount: '30.000' });
	const edit = {
		id: String(paid),
		payment_method: 'CASH',
		movement_date: '2026-10-21',
		reason: 'Pagó más'
	};
	expect(await editMovement(db, { ...edit, amount: '40.001' }, MANAGER)).toEqual({
		ok: false,
		message: 'Revisa los campos marcados en rojo antes de guardar.',
		errors: { amount: 'Supera el saldo del pedido ($40.000).' }
	});
	expect(await editMovement(db, { ...edit, amount: '40.000' }, MANAGER)).toEqual({
		ok: true,
		id: paid
	});
	const refund = await fixture.payment(orderId, {
		concept: 'INSTALLMENT_REFUND',
		amount: '20.000'
	});
	const refundEdit = { ...edit, id: String(refund), amount: '100.001' };
	expect(await editMovement(db, refundEdit, MANAGER)).toMatchObject({
		ok: false,
		errors: { amount: 'Devuelve más de lo pagado ($100.000).' }
	});
	expect(await editMovement(db, { ...refundEdit, amount: '100.000' }, MANAGER)).toMatchObject({
		ok: true
	});
	const dated = { ...edit, amount: '40.000', movement_date: '2026-10-20' };
	expect(await editMovement(db, dated, MANAGER)).toEqual({ ok: true, id: paid });
});

test("a deposit return's new amount is refused over the deposit received, its own amount taken out", async () => {
	const orderId = await fixture.order();
	await fixture.payment(orderId, { concept: 'SECURITY_DEPOSIT', amount: '50.000' });
	const refund = await fixture.payment(orderId, { concept: 'DEPOSIT_REFUND', amount: '20.000' });
	const edit = {
		id: String(refund),
		payment_method: 'CASH',
		movement_date: '2026-10-21',
		reason: 'Devolvió todo'
	};
	expect(await editMovement(db, { ...edit, amount: '50.001' }, MANAGER)).toEqual({
		ok: false,
		message: 'Revisa los campos marcados en rojo antes de guardar.',
		errors: { amount: 'Devuelve más del depósito recibido ($50.000).' }
	});
	expect(await editMovement(db, { ...edit, amount: '50.000' }, MANAGER)).toEqual({
		ok: true,
		id: refund
	});
});

test("a billed order's own payment still takes a new amount: Pago's refusals are for new entries, only the concept's limit holds", async () => {
	const line = [{ product_id: await fixture.product(), qty: 1, unit_price: 100_000 }];
	const orderId = await fixture.order({ order_items: line });
	const paid = await fixture.payment(orderId, { amount: '30.000' });
	await fixture.receivable([orderId]);
	expect((await getMovement(db, paid, MANAGER))?.lockedFields).toEqual({});
	const edit = {
		id: String(paid),
		payment_method: 'CASH',
		movement_date: '2026-10-21',
		reason: 'Eran veinte mil'
	};
	expect(await editMovement(db, { ...edit, amount: '100.001' }, MANAGER)).toMatchObject({
		ok: false,
		errors: { amount: 'Supera el saldo del pedido ($100.000).' }
	});
	expect(await editMovement(db, { ...edit, amount: '20.000' }, MANAGER)).toEqual({
		ok: true,
		id: paid
	});
});

async function expectRetentionLocked(id: number): Promise<void> {
	const retentionLock = expect.stringMatching(/^Se retuvo de lo que el pedido ya tenía/);
	expect((await getMovement(db, id, MANAGER))?.lockedFields).toEqual({
		movement_date: retentionLock,
		payment_method: retentionLock,
		amount: retentionLock
	});
	for (const [field, value] of [
		['amount', '1.000'],
		['movement_date', '2026-10-19'],
		['payment_method', 'TRANSFER']
	]) {
		const forged = { id: String(id), reason: 'Fue otro', bank_account: 'Nequi', [field]: value };
		expect(await editMovement(db, forged, MANAGER)).toMatchObject({
			ok: false,
			errors: { [field]: retentionLock }
		});
	}
}

test('both halves of a damage charge kept from the deposit take only description and payee', async () => {
	const line = [{ product_id: await fixture.product(), qty: 1, unit_price: 100_000 }];
	const orderId = await fixture.order({ status: 'OUT_FOR_PICKUP', order_items: line });
	await fixture.payment(orderId, { concept: 'SECURITY_DEPOSIT', amount: '50.000' });
	const items = [{ product_id: line[0].product_id, qty: 1, outcome: 'LOST' }];
	const incident = { order_id: orderId, incident_description: 'Copa rota', items };
	expect(await reportIncident(db, incident, DRIVER)).toMatchObject({ ok: true });
	const charge = await fixture.payment(orderId, {
		concept: 'DAMAGE_CHARGE',
		amount: '30.000',
		fee_source: 'DEPOSIT',
		description: 'Copa rota'
	});
	await expectRetentionLocked(charge);
	await expectRetentionLocked(charge - 1);
	const textOnly = { id: String(charge), description: 'Dos copas rotas', reason: 'Eran dos' };
	expect(await editMovement(db, textOnly, MANAGER)).toEqual({ ok: true, id: charge });
	expect(storedMovement(charge)).toMatchObject({ amount: 30000, payment_method: 'OTHER' });
	expect(storedMovement(charge - 1)).toMatchObject({ amount: -30000, payment_method: 'OTHER' });
	expect((await getMovement(db, charge, MANAGER))?.description).toBe('Dos copas rotas');
});

test('both halves of a cancellation fee kept from the payments take only description and payee', async () => {
	const orderId = await fixture.order();
	await fixture.payment(orderId, { amount: '80.000' });
	expect(
		await cancelOrder(db, { id: orderId, reason: 'El cliente canceló' }, MANAGER)
	).toMatchObject({ ok: true });
	const fee = await fixture.payment(orderId, {
		concept: 'CANCELLATION_FEE',
		amount: '20.000',
		fee_source: 'INSTALLMENTS'
	});
	await expectRetentionLocked(fee);
	await expectRetentionLocked(fee - 1);
	const textOnly = { id: String(fee - 1), payee: 'Ana Pérez', reason: 'Nombre' };
	expect(await editMovement(db, textOnly, MANAGER)).toEqual({ ok: true, id: fee - 1 });
	expect(storedMovement(fee - 1)).toMatchObject({
		concept: 'INSTALLMENT_REFUND',
		amount: -20000,
		payee: 'Ana Pérez'
	});
	expect(storedMovement(fee)).toMatchObject({ concept: 'CANCELLATION_FEE', amount: 20000 });
});

test('the concept filter takes one comma-separated «concepto» or the old repeated one, dropping unknowns', async () => {
	await recordMovement(db, { ...typedExpense, concept: 'RENT' }, MANAGER);
	await recordMovement(db, { ...typedExpense, concept: 'SUPPLIES_EXPENSE' }, MANAGER);
	await recordMovement(db, { ...typedExpense, concept: 'TRANSPORT_EXPENSE' }, MANAGER);
	const filters = { from: '2026-10-01', to: '2026-10-31' };
	for (const concepts of ['RENT,BOGUS,TRANSPORT_EXPENSE', ['RENT', 'TRANSPORT_EXPENSE,BOGUS']]) {
		const book = await getCashBook(db, { ...filters, concepts }, MANAGER);
		expect(book.filters.concepts).toEqual(['TRANSPORT_EXPENSE', 'RENT']);
		expect(book.entries.map((entry) => entry.id)).toEqual([3, 1]);
	}
	const all = await getCashBook(db, { ...filters, concepts: '' }, MANAGER);
	expect(all.filters.concepts).toEqual([]);
	expect(all.entries).toHaveLength(3);
});

test("the «Concepto» select offers «Todos» then the reader's concepts by Spanish label", async () => {
	const book = await getCashBook(db, {}, MANAGER);
	expect(book.conceptField).toEqual({
		selected: '',
		options: [
			{ value: '', label: 'Todos' },
			{ value: 'RENT', label: 'Arriendo' },
			{ value: 'CANCELLATION_FEE', label: 'Cargo por cancelación' },
			{ value: 'DAMAGE_CHARGE', label: 'Cobro por novedad' },
			{ value: 'SECURITY_DEPOSIT', label: 'Depósito de garantía' },
			{ value: 'DEPOSIT_REFUND', label: 'Devolución de depósito' },
			{ value: 'INSTALLMENT_REFUND', label: 'Devolución de pago' },
			{ value: 'TRANSPORT_EXPENSE', label: 'Gasto de transporte' },
			{ value: 'SUPPLIES_EXPENSE', label: 'Insumos' },
			{ value: 'OTHER_EXPENSE', label: 'Otro egreso' },
			{ value: 'OTHER_INCOME', label: 'Otro ingreso' },
			{ value: 'INSTALLMENT', label: 'Pago' },
			{ value: 'CARRIER_PAYMENT', label: 'Pago a transportador' },
			{ value: 'PAYROLL', label: 'Pago de nómina' }
		]
	});
	const sales = (await getCashBook(db, { concepts: 'PAYROLL' }, SALES)).conceptField;
	expect(sales.options.map((option) => option.value)).not.toContain('PAYROLL');
	expect(sales.options).toHaveLength(13);
	const one = (await getCashBook(db, { concepts: 'RENT' }, SALES)).conceptField;
	expect(one.selected).toBe('RENT');
	expect(one.options).toHaveLength(13);
});

test('a multi-concept filter adds its joined option right after «Todos», selected', async () => {
	const concepts = 'CANCELLATION_FEE,INSTALLMENT_REFUND,INSTALLMENT';
	const { conceptField } = await getCashBook(db, { concepts }, MANAGER);
	expect(conceptField.selected).toBe('INSTALLMENT,INSTALLMENT_REFUND,CANCELLATION_FEE');
	expect(conceptField.options.slice(0, 3)).toEqual([
		{ value: '', label: 'Todos' },
		{
			value: 'INSTALLMENT,INSTALLMENT_REFUND,CANCELLATION_FEE',
			label: 'Pago + Devolución de pago + Cargo por cancelación'
		},
		{ value: 'RENT', label: 'Arriendo' }
	]);
	expect(conceptField.options).toHaveLength(15);
});

test('movements in one batch each take their own number, worked out as each is inserted', async () => {
	await db.batch([
		...movementStatements(db, MANAGER, expense),
		...movementStatements(db, MANAGER, income),
		...movementStatements(db, MANAGER, expense)
	]);
	expect(receiptNumbers()).toEqual([
		{ amount: -45000, receipt_number: 1 },
		{ amount: 120000, receipt_number: 1 },
		{ amount: -45000, receipt_number: 2 }
	]);
});

test('hasCashEnvelope: no login or a cash-tab role has it; hasActiveCashEnvelope also asks for an active login', () => {
	const warehouse = JSON.stringify(['WAREHOUSE']);
	const sales = JSON.stringify(['SALES']);
	expect(hasCashEnvelope({ roles: null })).toBe(true);
	expect(hasActiveCashEnvelope({ roles: null })).toBe(false);
	expect(hasCashEnvelope({ roles: sales })).toBe(true);
	expect(hasCashEnvelope({ roles: warehouse })).toBe(false);
	expect(hasCashEnvelope({ roles: sales })).toBe(true);
	expect(hasActiveCashEnvelope({ roles: sales, active: 0 })).toBe(false);
	expect(hasActiveCashEnvelope({ roles: sales, active: 1 })).toBe(true);
});

test("linkedOutflowStatements applies Caja's entry rules; a future «Fecha» only for a Manager or Admin", async () => {
	const linked = (form: Record<string, string>) => ({
		form,
		concept: 'PAYROLL' as const,
		entity: { type: 'PAYROLL_RUN', id: 7 },
		amount: 100000
	});
	const base = { payment_method: 'CASH', movement_date: '2026-10-21' };
	expect(
		linkedOutflowStatements(db, MANAGER, linked({ ...base, payment_method: 'OTHER' }))
	).toMatchObject({
		ok: false,
		errors: { other_method: 'Escribe el medio de pago' }
	});
	const transfer = { ...base, payment_method: 'TRANSFER' };
	expect(linkedOutflowStatements(db, MANAGER, linked(transfer))).toMatchObject({
		ok: false,
		errors: { bank_account: 'Escribe la cuenta de destino' }
	});
	const tomorrow = { ...base, movement_date: '2026-10-22' };
	for (const actor of [SALES, DRIVER]) {
		expect(linkedOutflowStatements(db, actor, linked(tomorrow))).toMatchObject({
			ok: false,
			errors: { movement_date: 'La fecha no puede ser futura' }
		});
	}
	for (const actor of [MANAGER, ADMIN]) {
		expect(Array.isArray(linkedOutflowStatements(db, actor, linked(tomorrow)))).toBe(true);
	}
});
