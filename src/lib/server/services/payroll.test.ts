import { isHttpError } from '@sveltejs/kit';
import type { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { Actor } from '../actor';
import { createFixture, MANAGER } from '../db/fixture';
import { movementStatements } from './cash';
import { addNote } from './notes';
import { endEmployment, updateEmployee } from './employees';
import {
	annulPayment,
	getPayrollRun,
	getRunTimeline,
	getReceipt,
	listPayrollRuns,
	openWeek,
	payRun,
	recordPayment,
	saveDraft,
	type Draft,
	type PayrollWeek
} from './payroll';
import { updateHolidays } from './settings';
import { saveEmployeePunch } from './timesheets';
import { recordOffset } from './cash';

const TODAY = '2026-10-17';
const WEEK = '2026-10-12';
const PREVIOUS_WEEK = '2026-10-05';

let fixture: ReturnType<typeof createFixture>;
let db: D1Database;
let database: DatabaseSync;
let ana: Actor;
let anaId: number;

async function hire(fullName: string, start: string): Promise<number> {
	const { employeeId } = await fixture.employee({
		roles: ['WAREHOUSE'],
		full_name: fullName,
		start
	});
	return Number(employeeId);
}

const PUNCHES = ['morningIn', 'morningOut', 'afternoonIn', 'afternoonOut'];

async function punch(workDate: string, ...times: [string, string, string | null, string | null]) {
	for (const [index, time] of times.entries()) {
		if (null === time) {
			continue;
		}
		const [hour, minute] = time.split(':').map(Number);
		const dial = {
			hour: String(hour % 12 || 12),
			minute: String(minute),
			period: hour < 12 ? 'am' : 'pm'
		};
		const input = {
			employee_id: String(anaId),
			work_date: workDate,
			punch: PUNCHES[index],
			...dial
		};
		const result = await saveEmployeePunch(db, input, MANAGER);
		if (!result.ok) {
			throw new Error(result.message);
		}
	}
}

beforeEach(async () => {
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime(new Date(`${TODAY}T17:00:00Z`));
	fixture = createFixture();
	({ db, database } = fixture);
	ana = await fixture.employee({
		roles: ['WAREHOUSE'],
		full_name: 'Ana Pérez',
		document_id: '1036452118',
		start: '2026-07-01'
	});
	anaId = Number(ana.employeeId);
});

afterEach(() => {
	vi.useRealTimers();
});

async function open(week = WEEK, employeeId: number | null = anaId): Promise<PayrollWeek> {
	const opened = await openWeek(db, { employeeId, week }, MANAGER);
	if (null === opened) {
		throw new Error('The employee didn’t work the period');
	}
	return opened;
}

async function openDraft(week = WEEK): Promise<Draft> {
	const { draft } = await open(week);
	if (null === draft) {
		throw new Error('No draft');
	}
	return draft;
}

const line = (draft: Draft, concept: string) =>
	draft.earnings.find((each) => concept === each.concept)!;

function formOf(draft: Draft, periodStart: string, overrides: Record<string, string> = {}) {
	const values: Record<string, string> = {
		employee_id: String(draft.employeeId),
		period_start: periodStart,
		week_number: String(draft.weekNumber),
		payment_date: draft.paymentDate
	};
	for (const each of draft.earnings) {
		values[each.concept] =
			null === each.qty ? String(each.amount) : String(Math.round(each.qty * 100) / 100);
	}
	for (const each of draft.deductions.filter(
		({ concept }) => 'LOANS' === concept || 'OTHER' === concept
	)) {
		values[each.concept] = String(each.amount);
		values[`${each.concept}.description`] = each.description ?? '';
	}
	return { ...values, ...overrides };
}

function runRow() {
	return database
		.prepare('select * from payroll_runs where employee_id = ? and period_start = ?')
		.get(anaId, WEEK) as Record<string, string | number | null>;
}

test('a new draft comes pre-filled: six days, Sunday rest, the hours log, and nothing typed in', async () => {
	await punch('2026-10-11', '08:00', '10:00', null, null);
	await punch('2026-10-15', '07:00', '12:00', '13:00', '17:00');
	const draft = await openDraft();
	expect(draft.isSaved).toBe(false);
	expect(draft.paymentDate).toBe(TODAY);
	expect(line(draft, 'DAYS_WORKED')).toMatchObject({ qty: 6, amount: 350181 });
	expect(line(draft, 'SUNDAY_REST')).toMatchObject({ qty: 1, amount: 58364 });
	expect(line(draft, 'OVERTIME_DAY')).toMatchObject({ qty: 2, derivedQty: 2, amount: 20844 });
	expect(line(draft, 'HOLIDAY_SURCHARGE')).toMatchObject({ qty: 2, derivedQty: 2, amount: 31683 });
	expect(line(draft, 'HOLIDAY_OVERTIME_DAY')).toMatchObject({ qty: 0, derivedQty: 0 });
	expect(line(draft, 'TRANSPORT_ALLOWANCE')).toMatchObject({ qty: 6, amount: 49819 });
	expect(line(draft, 'NON_SALARY_BONUS')).toEqual({
		concept: 'NON_SALARY_BONUS',
		qty: null,
		derivedQty: null,
		amount: 0
	});
	expect(
		draft.deductions.filter(({ amount }) => 0 === amount).map(({ concept }) => concept)
	).toEqual(['LOANS', 'OTHER']);
	const amounts = draft.earnings.reduce((sum, each) => sum + each.amount, 0);
	expect(draft.totalEarnings).toBe(amounts);
});

test('a new draft only counts the days employed: hired or gone mid-week', async () => {
	const hiredId = await hire('Luis Gómez', '2026-10-15');
	const goneId = await hire('Pedro Ruiz', '2026-07-01');
	await endEmployment(db, { id: String(goneId), end: '2026-10-13' }, MANAGER);
	for (const [employeeId, days] of [
		[hiredId, 3],
		[goneId, 2]
	]) {
		const { draft } = await open(WEEK, employeeId);
		expect(line(draft!, 'DAYS_WORKED').qty).toBe(days);
		expect(line(draft!, 'TRANSPORT_ALLOWANCE').qty).toBe(days);
		expect(line(draft!, 'SUNDAY_REST').qty).toBe(1);
	}
});

test("a week's own Saturday and Sunday hours go to the next week's settlement", async () => {
	await punch('2026-10-10', '07:00', '12:00', '13:00', '16:00');
	expect(line(await openDraft(PREVIOUS_WEEK), 'OVERTIME_DAY').qty).toBe(0);
	expect(line(await openDraft(WEEK), 'OVERTIME_DAY').qty).toBe(1);
});

test('saving creates the draft with its event and snapshots; saving again edits it', async () => {
	await punch('2026-10-15', '07:00', '12:00', '13:00', '17:00');
	const draft = await openDraft();
	expect(await saveDraft(db, formOf(draft, WEEK, { NON_SALARY_BONUS: '50.000' }), MANAGER)).toEqual(
		{
			ok: true
		}
	);
	const row = runRow();
	expect(row).toMatchObject({
		status: 'DRAFT',
		period_end: TODAY,
		prepared_by: 'manager'
	});
	expect(JSON.parse(String(row.employee_snapshot))).toEqual({
		full_name: 'Ana Pérez',
		id_number: '1036452118',
		position: 'Bodega',
		hire_date: '2026-07-01'
	});
	const snapshot = JSON.parse(String(row.settings_snapshot));
	expect(snapshot.PAYROLL_OVERTIME_DAY_FACTOR).toBe('125');
	expect(JSON.parse(snapshot.PAYROLL_HOLIDAYS)).toContainEqual({
		date: '2026-10-12',
		label: 'Día de la Raza'
	});
	const reopened = await openDraft();
	expect(reopened.isSaved).toBe(true);
	expect(line(reopened, 'NON_SALARY_BONUS').amount).toBe(50000);
	expect(await saveDraft(db, formOf(reopened, WEEK, { LOANS: '30000' }), MANAGER)).toEqual({
		ok: true
	});
	const events = database
		.prepare("select action from events where entity_type = 'PAYROLL_RUN' order by id")
		.all();
	expect(events).toEqual([{ action: 'CREATED' }, { action: 'EDITED' }]);
});

test('opening a draft recalculates the hours rows, keeping the ones the MANAGER corrected', async () => {
	await punch('2026-10-11', '08:00', '10:00', null, null);
	await punch('2026-10-15', '07:00', '12:00', '13:00', '17:00');
	const draft = await openDraft();
	await saveDraft(db, formOf(draft, WEEK, { OVERTIME_DAY: '1' }), MANAGER);
	await punch('2026-10-11', '08:00', '11:00', null, null);
	await punch('2026-10-15', '07:00', '12:00', '13:00', '18:00');
	const reopened = await openDraft();
	expect(line(reopened, 'HOLIDAY_SURCHARGE')).toMatchObject({ qty: 3, derivedQty: 3 });
	expect(line(reopened, 'OVERTIME_DAY')).toMatchObject({ qty: 1, derivedQty: 3, amount: 10422 });
});

test('the hours rows keep the exact minute: an untouched row never reads as corrected', async () => {
	await punch('2026-10-15', '07:00', '12:00', '13:00', '15:17');
	const draft = await openDraft();
	expect(formOf(draft, WEEK).OVERTIME_DAY).toBe('0.28');
	await saveDraft(db, formOf(draft, WEEK), MANAGER);
	await punch('2026-10-15', '07:00', '12:00', '13:00', '15:30');
	expect(line(await openDraft(), 'OVERTIME_DAY')).toMatchObject({ qty: 0.5, derivedQty: 0.5 });
});

test('a draft uses the current settings: a holiday added while preparing it counts', async () => {
	await punch('2026-10-15', '07:00', '12:00', '13:00', '17:00');
	await saveDraft(db, formOf(await openDraft(), WEEK), MANAGER);
	const holidays = JSON.parse(
		String(
			database.prepare("select value from settings where key = 'PAYROLL_HOLIDAYS'").get()?.value
		)
	) as { date: string; label: string }[];
	const withThursday = [...holidays, { date: '2026-10-15', label: 'Prueba' }].sort(
		(first, second) => first.date.localeCompare(second.date)
	);
	const added = await updateHolidays(db, { holidays: JSON.stringify(withThursday) }, MANAGER);
	expect(added).toEqual({ ok: true });
	const reopened = await openDraft();
	expect(line(reopened, 'OVERTIME_DAY').qty).toBe(0);
	expect(line(reopened, 'HOLIDAY_SURCHARGE').qty).toBe(7);
	expect(line(reopened, 'HOLIDAY_OVERTIME_DAY').qty).toBe(2);
	await saveDraft(db, formOf(reopened, WEEK), MANAGER);
	const snapshot = JSON.parse(String(runRow().settings_snapshot));
	expect(JSON.parse(snapshot.PAYROLL_HOLIDAYS)).toContainEqual({
		date: '2026-10-15',
		label: 'Prueba'
	});
});

test('a worked Monday festivo stays among the days worked, with recargo festivo and overtime on top', async () => {
	await punch(WEEK, '19:00', '23:59', null, null);
	await punch('2026-10-11', '08:00', '12:00', '13:00', '18:00');
	const draft = await openDraft();
	expect(line(draft, 'DAYS_WORKED').qty).toBe(6);
	expect(line(draft, 'SUNDAY_REST').qty).toBe(1);
	expect(line(draft, 'HOLIDAY_SURCHARGE')).toMatchObject({ qty: 7, derivedQty: 7 });
	expect(line(draft, 'HOLIDAY_NIGHT_SURCHARGE').derivedQty).toBeCloseTo(299 / 60, 9);
	expect(line(draft, 'HOLIDAY_OVERTIME_DAY')).toMatchObject({ qty: 2, derivedQty: 2 });
	const corrected = formOf(draft, WEEK, { HOLIDAY_NIGHT_SURCHARGE: '4' });
	expect(await saveDraft(db, corrected, MANAGER)).toEqual({ ok: true });
	expect(line(await openDraft(), 'HOLIDAY_NIGHT_SURCHARGE')).toMatchObject({
		qty: 4,
		amount: 75039
	});
});

test('«Otros» is not saved without a description', async () => {
	const draft = await openDraft();
	const result = await saveDraft(db, formOf(draft, WEEK, { OTHER: '20.000' }), MANAGER);
	expect(result).toMatchObject({
		ok: false,
		errors: { 'OTHER.description': 'Escribe la descripción. «Otros» no se guarda sin ella.' }
	});
	expect(runRow()).toBeUndefined();
	const described = { OTHER: '20.000', 'OTHER.description': 'Copa rota pedido #1043' };
	expect(await saveDraft(db, formOf(draft, WEEK, described), MANAGER)).toEqual({ ok: true });
	expect((await openDraft()).deductions.at(-1)).toEqual({
		concept: 'OTHER',
		amount: 20000,
		description: 'Copa rota pedido #1043'
	});
});

test('the week number is proposed as the previous one + 1, and is editable', async () => {
	const previous = await openDraft(PREVIOUS_WEEK);
	await saveDraft(db, formOf(previous, PREVIOUS_WEEK, { week_number: '41' }), MANAGER);
	const draft = await openDraft();
	expect(draft).toMatchObject({ weekNumber: 42, previousWeekNumber: 41 });
	await saveDraft(db, formOf(draft, WEEK, { week_number: '43' }), MANAGER);
	expect((await openDraft()).weekNumber).toBe(43);
});

test('the first settlement of January is proposed as week 1', async () => {
	vi.setSystemTime(new Date('2027-01-02T17:00:00Z'));
	const december = await openDraft('2026-12-21');
	await saveDraft(db, formOf(december, '2026-12-21', { week_number: '51' }), MANAGER);
	expect(await openDraft('2026-12-28')).toMatchObject({ weekNumber: 1, previousWeekNumber: null });
});

const CASH = { payment_method: 'CASH' };

function movements() {
	return database
		.prepare(
			'select concept, payment_method, amount, movement_date, entity_type, entity_id, attributes from cash_movements'
		)
		.all();
}

test('the PAYROLL movement takes the next comprobante de egreso number', async () => {
	const expense = {
		concept: 'OTHER_EXPENSE',
		payment_method: 'CASH',
		amount: -45000,
		movement_date: TODAY,
		entity_type: null,
		entity_id: null,
		attributes: { description: 'Compra de jabón' }
	} as const;
	await db.batch(movementStatements(db, MANAGER, expense));
	await recordPayment(db, { ...formOf(await openDraft(), WEEK), ...CASH }, MANAGER);
	const payroll = database
		.prepare("select receipt_number from cash_movements where concept = 'PAYROLL'")
		.get();
	expect(payroll?.receipt_number).toBe(2);
});

test('recording the payment marks it PAID and writes its PAYROLL movement, in one action', async () => {
	const draft = await openDraft();
	const typed = { NON_SALARY_BONUS: '50.000' };
	expect(await recordPayment(db, { ...formOf(draft, WEEK, typed), ...CASH }, MANAGER)).toEqual({
		ok: true
	});
	const row = runRow();
	expect(row.status).toBe('PAID');
	expect(row.net_pay).toBe(draft.netPay + 50000);
	expect(movements()).toEqual([
		{
			concept: 'PAYROLL',
			payment_method: 'CASH',
			amount: -row.net_pay!,
			movement_date: TODAY,
			entity_type: 'PAYROLL_RUN',
			entity_id: row.id,
			attributes: '{}'
		}
	]);
	const events = database
		.prepare(
			"select entity_type, action from events where entity_type in ('PAYROLL_RUN', 'CASH_MOVEMENT') order by id"
		)
		.all();
	expect(events).toEqual([
		{ entity_type: 'PAYROLL_RUN', action: 'CREATED' },
		{ entity_type: 'PAYROLL_RUN', action: 'PAID' },
		{ entity_type: 'CASH_MOVEMENT', action: 'CREATED' }
	]);
});

test('a paid settlement shows what was stored and is never written again', async () => {
	await recordPayment(db, { ...formOf(await openDraft(), WEEK), ...CASH }, MANAGER);
	const raise = {
		id: String(anaId),
		phone: '3106452118',
		full_name: 'Ana Pérez',
		document_id: '1036452118',
		monthly_salary: '2.000.000',
		position: 'Bodega'
	};
	expect(await updateEmployee(db, raise, MANAGER)).toEqual({ ok: true, id: anaId });
	const paid = await openDraft();
	expect(paid.status).toBe('PAID');
	expect(line(paid, 'DAYS_WORKED')).toMatchObject({ qty: 6, amount: 350181 });
	expect(paid.payment).toMatchObject({
		method: 'CASH',
		amount: paid.netPay,
		movementDate: TODAY,
		recordedBy: 'manager',
		employeeName: 'Ana Pérez'
	});
	const refusal = { ok: false, message: 'Esta liquidación ya se pagó: no se puede cambiar' };
	expect(await saveDraft(db, formOf(paid, WEEK), MANAGER)).toMatchObject(refusal);
	expect(await recordPayment(db, { ...formOf(paid, WEEK), ...CASH }, MANAGER)).toMatchObject(
		refusal
	);
	expect(movements()).toHaveLength(1);
});

test("a settlement's notas come once its run exists, and a paid one still takes them", async () => {
	expect(await openDraft()).toMatchObject({ runId: null, notes: [] });
	await saveDraft(db, formOf(await openDraft(), WEEK), MANAGER);
	const { runId } = await openDraft();
	expect(runId).toBe(runRow().id);
	const note = { subject: 'PAYROLL_RUN', id: runId, text: 'Se le prestaron $50.000' };
	expect(await addNote(db, note, MANAGER)).toMatchObject({ ok: true });
	await recordPayment(db, { ...formOf(await openDraft(), WEEK), ...CASH }, MANAGER);
	expect(await addNote(db, { ...note, text: 'Pagado en la bodega' }, MANAGER)).toMatchObject({
		ok: true
	});
	expect((await openDraft()).notes).toMatchObject([
		{ text: 'Pagado en la bodega', author: 'manager', canChange: true },
		{ text: 'Se le prestaron $50.000' }
	]);
	const receipt = await getReceipt(db, { employeeId: anaId, week: WEEK }, MANAGER);
	expect('draft' in receipt && receipt.draft).not.toHaveProperty('notes');
});

test('a settlement paid before a rename keeps the old name and ID number', async () => {
	await recordPayment(db, { ...formOf(await openDraft(), WEEK), ...CASH }, MANAGER);
	const renamed = {
		id: String(anaId),
		phone: '3106452118',
		full_name: 'Ana María Pérez',
		document_id: '1036452119',
		monthly_salary: '1750905',
		position: 'Bodega'
	};
	expect(await updateEmployee(db, renamed, MANAGER)).toEqual({ ok: true, id: anaId });
	expect((await openDraft()).payment).toMatchObject({
		employeeName: 'Ana Pérez',
		employeeIdNumber: '1036452118'
	});
});

test("a transfer keeps a copy of the account, pre-filled from the employee's", async () => {
	const details = {
		id: String(anaId),
		phone: '3106452118',
		full_name: 'Ana Pérez',
		document_id: '1036452118',
		monthly_salary: '1750905',
		position: 'Bodega',
		salary_bank_account: 'Bancolombia ahorros 0123-456789-01'
	};
	await updateEmployee(db, details, MANAGER);
	const draft = await openDraft();
	expect(draft.employeeBankAccount).toBe('Bancolombia ahorros 0123-456789-01');
	const transfer = { payment_method: 'TRANSFER', bank_account: '' };
	expect(await recordPayment(db, { ...formOf(draft, WEEK), ...transfer }, MANAGER)).toMatchObject({
		ok: false,
		errors: { bank_account: 'Escribe la cuenta de destino' }
	});
	expect(runRow()).toBeUndefined();
	const otherAccount = { payment_method: 'TRANSFER', bank_account: 'Nequi 300 123 4567' };
	await recordPayment(db, { ...formOf(draft, WEEK), ...otherAccount }, MANAGER);
	expect(movements()).toMatchObject([{ attributes: '{"bank_account":"Nequi 300 123 4567"}' }]);
	expect((await openDraft()).payment).toMatchObject({
		bankAccount: 'Nequi 300 123 4567',
		otherMethod: null
	});
});

test('with «Otro», recording fails without «¿Cuál medio de pago?», which lands in attributes', async () => {
	const draft = await openDraft();
	const other = { payment_method: 'OTHER', bank_account: 'ignorada' };
	expect(await recordPayment(db, { ...formOf(draft, WEEK), ...other }, MANAGER)).toMatchObject({
		ok: false,
		errors: { other_method: 'Escribe el medio de pago' }
	});
	const described = { ...other, other_method: 'Nequi' };
	expect(await recordPayment(db, { ...formOf(draft, WEEK), ...described }, MANAGER)).toEqual({
		ok: true
	});
	expect(movements()).toMatchObject([
		{ payment_method: 'OTHER', attributes: '{"other_method":"Nequi"}' }
	]);
	expect((await openDraft()).payment).toMatchObject({ bankAccount: null, otherMethod: 'Nequi' });
});

test('the employee picked earlier is kept if they worked the period, or the first one shows', async () => {
	const luisId = await hire('Luis Gómez', '2026-07-01');
	const leftId = await hire('Pedro Ruiz', '2026-07-01');
	await endEmployment(db, { id: String(leftId), end: '2026-09-30' }, MANAGER);
	const opened = (preferredEmployeeId: number) =>
		openWeek(db, { employeeId: null, preferredEmployeeId, week: WEEK }, MANAGER);
	expect((await opened(luisId))?.draft?.employeeId).toBe(luisId);
	expect((await opened(leftId))?.draft?.employeeId).toBe(anaId);
});

test('only the employees who worked in the period are offered, and only to ADMIN and MANAGER', async () => {
	const leftId = await hire('Luis Gómez', '2026-07-01');
	await endEmployment(db, { id: String(leftId), end: '2026-09-30' }, MANAGER);
	const week = await open(WEEK, null);
	expect(week.employees.map(({ fullName }) => fullName)).toEqual(['Ana Pérez']);
	expect(week.draft?.employeeId).toBe(anaId);
	expect(await openWeek(db, { employeeId: leftId, week: WEEK }, MANAGER)).toBeNull();
	await expect(openWeek(db, { employeeId: anaId, week: WEEK }, ana)).rejects.toSatisfy(
		(thrown) => isHttpError(thrown) && 403 === thrown.status
	);
	expect(await saveDraft(db, { employee_id: String(leftId) }, MANAGER)).toMatchObject({
		ok: false
	});
});

test('the receipt prints a paid settlement: its snapshot, who prepared it, and the company header', async () => {
	const draft = await openDraft();
	expect(await getReceipt(db, { employeeId: anaId, week: WEEK }, MANAGER)).toEqual({
		missing: 'payment'
	});
	await recordPayment(db, { ...formOf(draft, WEEK), ...CASH }, MANAGER);
	const receipt = await getReceipt(db, { employeeId: anaId, week: TODAY }, MANAGER);
	if ('missing' in receipt) {
		throw new Error('No receipt');
	}
	expect(receipt.periodStart).toBe(WEEK);
	expect(receipt.extraHours).toEqual({ start: '2026-10-10', end: '2026-10-16' });
	expect(receipt.payment).toMatchObject({
		employeeName: 'Ana Pérez',
		employeeIdNumber: '1036452118',
		employeePosition: 'Bodega',
		preparedBy: 'manager'
	});
	expect(receipt.company.COMPANY_NAME).toBe('Banquetes Consuelo C');
	const otherId = await hire('Luis Gómez', '2026-07-01');
	expect(await getReceipt(db, { employeeId: otherId, week: WEEK }, MANAGER)).toEqual({
		missing: 'payment'
	});
});

async function runFor(employeeId: number, week: string, overrides: Record<string, string> = {}) {
	const { draft } = await open(week, employeeId);
	const form = formOf(draft!, week, overrides);
	const result = overrides.payment_method
		? await recordPayment(db, form, MANAGER)
		: await saveDraft(db, form, MANAGER);
	if (!result.ok) {
		throw new Error('The run was not saved');
	}
}

function summary(page: Awaited<ReturnType<typeof listPayrollRuns>>) {
	return page.runs.map(({ employeeName, status, paymentDate, weekNumber, year }) => ({
		employeeName,
		status,
		paymentDate,
		weekNumber,
		year
	}));
}

test('the runs list opens on this week, paid ones show their payment date and drafts none', async () => {
	const luisId = await hire('Luis Gómez', '2026-07-01');
	await runFor(anaId, WEEK, { ...CASH });
	await runFor(luisId, WEEK);
	await runFor(anaId, PREVIOUS_WEEK);
	const page = await listPayrollRuns(db, {}, MANAGER);
	expect(page.filters).toMatchObject({ from: WEEK, to: '2026-10-18' });
	expect(summary(page)).toEqual([
		{ employeeName: 'Ana Pérez', status: 'PAID', paymentDate: TODAY, weekNumber: 1, year: 2026 },
		{ employeeName: 'Luis Gómez', status: 'DRAFT', paymentDate: null, weekNumber: 1, year: 2026 }
	]);
	expect(page.total).toBe(2);
});

test('the runs list filters by dates over the planned payment date, employee text and status', async () => {
	const luisId = await hire('Luis Gómez', '2026-07-01');
	await runFor(anaId, PREVIOUS_WEEK, { ...CASH });
	await runFor(anaId, WEEK, { ...CASH });
	await runFor(luisId, WEEK);
	const names = async (input: object) =>
		summary(await listPayrollRuns(db, input, MANAGER)).map((run) => run.employeeName);
	expect(await names({ from: '2026-10-01', to: '2026-10-11' })).toEqual(['Ana Pérez']);
	expect(await names({ from: '2026-10-01', to: '2026-10-31' })).toEqual([
		'Ana Pérez',
		'Luis Gómez',
		'Ana Pérez'
	]);
	expect(await names({ text: 'gomez' })).toEqual(['Luis Gómez']);
	expect(await names({ text: 'ANA pe' })).toEqual(['Ana Pérez']);
	expect(await names({ text: '1036452118' })).toEqual(['Ana Pérez']);
	expect(await names({ status: 'DRAFT' })).toEqual(['Luis Gómez']);
	expect(await names({ status: 'PAID', from: '2026-10-01', to: '2026-10-31' })).toEqual([
		'Ana Pérez',
		'Ana Pérez'
	]);
	expect(await names({ status: 'nope' })).toEqual(['Ana Pérez', 'Luis Gómez']);
});

test('the runs list sorts newest payment first, then employee A to Z, and finds retired employees', async () => {
	const luisId = await hire('Luis Gómez', '2026-07-01');
	await runFor(luisId, WEEK, { payment_date: '2026-10-16' });
	await runFor(anaId, WEEK, { payment_date: '2026-10-16' });
	await runFor(anaId, PREVIOUS_WEEK, { payment_date: '2026-10-17' });
	await endEmployment(db, { id: String(luisId), end: '2026-10-31' }, MANAGER);
	const page = await listPayrollRuns(db, { from: '2026-10-01', to: '2026-10-31' }, MANAGER);
	expect(summary(page).map(({ employeeName, status }) => [employeeName, status])).toEqual([
		['Ana Pérez', 'DRAFT'],
		['Ana Pérez', 'DRAFT'],
		['Luis Gómez', 'DRAFT']
	]);
	await endEmployment(db, { id: String(anaId), end: '2026-10-31' }, MANAGER);
	const retired = await listPayrollRuns(
		db,
		{ text: 'ana', from: '2026-10-01', to: '2026-10-31' },
		MANAGER
	);
	expect(retired.total).toBe(2);
});

test("Semana's year is the year of the period's last day", async () => {
	vi.setSystemTime(new Date('2027-01-05T17:00:00Z'));
	await runFor(anaId, '2026-12-28', { payment_date: '2027-01-02' });
	const page = await listPayrollRuns(db, { from: '2026-12-01', to: '2027-01-31' }, MANAGER);
	expect(summary(page)[0]).toMatchObject({ weekNumber: 1, year: 2027 });
});

test('the runs list paginates by 20 and clamps the page', async () => {
	vi.setSystemTime(new Date('2027-03-20T17:00:00Z'));
	for (let index = 0; index < 21; index += 1) {
		const week = new Date(Date.UTC(2026, 9, 12 + 7 * index)).toISOString().slice(0, 10);
		await runFor(anaId, week);
	}
	const input = { from: '2026-01-01', to: '2027-12-31' };
	const first = await listPayrollRuns(db, input, MANAGER);
	expect([first.runs.length, first.total, first.pageCount]).toEqual([20, 21, 2]);
	const last = await listPayrollRuns(db, { ...input, page: '9' }, MANAGER);
	expect([last.runs.length, last.filters.page]).toEqual([1, 2]);
});

test('only ADMIN and MANAGER read the runs list', async () => {
	await expect(listPayrollRuns(db, {}, ana)).rejects.toSatisfy(
		(thrown) => isHttpError(thrown) && 403 === thrown.status
	);
});

test('a run is read by its id with its employee, week and status; a missing one is null', async () => {
	await runFor(anaId, WEEK);
	const [{ id }] = (await listPayrollRuns(db, {}, MANAGER)).runs;
	expect(await getPayrollRun(db, String(id), MANAGER)).toEqual({
		id,
		employeeId: anaId,
		periodStart: WEEK,
		status: 'DRAFT'
	});
	expect(await getPayrollRun(db, '9999', MANAGER)).toBeNull();
	expect(await getPayrollRun(db, 'abc', MANAGER)).toBeNull();
});

async function savedRun(overrides: Record<string, string> = {}) {
	await saveDraft(db, formOf(await openDraft(), WEEK, overrides), MANAGER);
	const draft = await openDraft();
	return { id: draft.runId!, netPay: draft.netPay };
}

function payForm(run: { id: number; netPay: number }, overrides: Record<string, string> = {}) {
	return {
		liquidacion: String(run.id),
		net_pay: String(run.netPay),
		payment_method: 'CASH',
		movement_date: TODAY,
		...overrides
	};
}

test('paying a saved run writes its PAYROLL movement, the PAID status and the date on both, in one go', async () => {
	const run = await savedRun();
	const result = await payRun(db, payForm(run, { movement_date: '2026-10-14' }), MANAGER);
	expect(result).toMatchObject({ ok: true, id: 1 });
	expect(runRow()).toMatchObject({ status: 'PAID', payment_date: '2026-10-14' });
	expect(movements()).toMatchObject([
		{ concept: 'PAYROLL', amount: -run.netPay, movement_date: '2026-10-14', entity_id: run.id }
	]);
});

test('a run no longer in borrador, or whose Neto changed since the form opened, is refused', async () => {
	const run = await savedRun();
	const stale = 'La liquidación cambió; revísala y paga de nuevo';
	expect(
		await payRun(db, payForm(run, { net_pay: String(run.netPay + 1) }), MANAGER)
	).toMatchObject({
		ok: false,
		message: stale
	});
	expect(runRow().status).toBe('DRAFT');
	await payRun(db, payForm(run), MANAGER);
	expect(await payRun(db, payForm(run), MANAGER)).toMatchObject({ ok: false, message: stale });
	expect(movements()).toHaveLength(1);
});

test("a payroll payment gets Caja's cash-entry rules and messages", async () => {
	const run = await savedRun();
	const refusals = [
		[{ movement_date: '' }, { movement_date: expect.any(String) }],
		[
			{ payment_method: 'TRANSFER', bank_account: '' },
			{ bank_account: 'Escribe la cuenta de destino' }
		],
		[{ payment_method: 'OTHER', other_method: '' }, { other_method: 'Escribe el medio de pago' }]
	] as const;
	for (const [overrides, errors] of refusals) {
		const result = await payRun(db, payForm(run, overrides), MANAGER);
		expect(result).toMatchObject({ ok: false, errors });
	}
	expect(movements()).toHaveLength(0);
	expect(runRow().status).toBe('DRAFT');
});

test("the account of a transfer is this payment's, and the optional nota lands on the movement", async () => {
	const run = await savedRun();
	const form = payForm(run, {
		payment_method: 'TRANSFER',
		bank_account: 'Nequi 300 123 4567',
		notes: 'Pagado por la mañana'
	});
	await payRun(db, form, MANAGER);
	expect(movements()).toMatchObject([{ attributes: '{"bank_account":"Nequi 300 123 4567"}' }]);
	const notes = database.prepare('select entity_type, body from notes').all();
	expect(notes).toEqual([{ entity_type: 'CASH_MOVEMENT', body: 'Pagado por la mañana' }]);
});

test("the slip carries the live PAYROLL movement's comprobante de egreso number", async () => {
	const run = await savedRun();
	await payRun(db, payForm(run), MANAGER);
	const receipt = await getReceipt(db, { employeeId: anaId, week: WEEK }, MANAGER);
	expect('payment' in receipt && receipt.payment).toMatchObject({
		receiptNumber: 1,
		movementId: 1
	});
});

async function paidRun(overrides: Record<string, string> = {}) {
	const run = await savedRun();
	await payRun(db, payForm(run, overrides), MANAGER);
	return run;
}

const annulForm = (run: { id: number }, overrides: Record<string, string> = {}) => ({
	liquidacion: String(run.id),
	reason: 'Se pagó a otra cuenta',
	...overrides
});

test("«Anular pago» writes the contrario with the payment's own fields, its nota, and sends the run back to DRAFT", async () => {
	const run = await paidRun({
		payment_method: 'TRANSFER',
		bank_account: 'Nequi 300 123 4567',
		movement_date: '2026-10-14'
	});
	expect(await annulPayment(db, annulForm(run), MANAGER)).toEqual({ ok: true, id: 2 });
	const [payment, contrary] = database
		.prepare('select * from cash_movements order by id')
		.all() as Record<string, string | number | null>[];
	expect(contrary).toMatchObject({
		concept: 'PAYROLL',
		payment_method: 'TRANSFER',
		amount: run.netPay,
		movement_date: '2026-10-14',
		entity_type: 'PAYROLL_RUN',
		entity_id: run.id,
		reverses_id: payment.id
	});
	expect(JSON.parse(String(contrary.attributes))).toMatchObject({
		bank_account: 'Nequi 300 123 4567'
	});
	expect(Number(payment.amount) + Number(contrary.amount)).toBe(0);
	expect(database.prepare('select entity_type, entity_id, body from notes').all()).toEqual([
		{ entity_type: 'CASH_MOVEMENT', entity_id: 2, body: 'Se pagó a otra cuenta' }
	]);
	expect(runRow().status).toBe('DRAFT');
});

test('«Anular pago» needs a reason, a PAID run and a manager or admin', async () => {
	const run = await savedRun();
	expect(await annulPayment(db, annulForm(run), MANAGER)).toMatchObject({ ok: false });
	await payRun(db, payForm(run), MANAGER);
	expect(await annulPayment(db, annulForm(run, { reason: '  ' }), MANAGER)).toMatchObject({
		ok: false
	});
	const thrown = await annulPayment(db, annulForm(run), ana).catch((caught: unknown) => caught);
	expect(isHttpError(thrown, 403)).toBe(true);
	expect(runRow().status).toBe('PAID');
	expect(movements()).toHaveLength(1);
	await annulPayment(db, annulForm(run), MANAGER);
	expect(await annulPayment(db, annulForm(run), MANAGER)).toMatchObject({ ok: false });
	expect(movements()).toHaveLength(2);
});

test('an annulled run lifts both freezes and can be paid again, its slip showing the live comprobante', async () => {
	const run = await paidRun();
	const punch = {
		employee_id: String(anaId),
		work_date: '2026-10-14',
		punch: 'morningIn',
		hour: '7',
		minute: '0',
		period: 'am'
	};
	expect(await saveEmployeePunch(db, punch, MANAGER)).toMatchObject({ ok: false });
	await annulPayment(db, annulForm(run), MANAGER);
	expect(await saveEmployeePunch(db, punch, MANAGER)).toEqual({ ok: true });
	expect((await open()).draft).toMatchObject({ status: 'DRAFT', payment: null });
	const again = await openDraft();
	await payRun(db, payForm({ id: run.id, netPay: again.netPay }), MANAGER);
	const receipt = await getReceipt(db, { employeeId: anaId, week: WEEK }, MANAGER);
	expect('payment' in receipt && receipt.payment).toMatchObject({
		movementId: 3,
		receiptNumber: 2
	});
});

test('Caja refuses to offset a PAYROLL movement: it is annulled from its liquidación', async () => {
	await paidRun();
	const result = await recordOffset(
		db,
		{ reverses_id: '1', payment_method: 'CASH', movement_date: TODAY },
		MANAGER
	);
	expect(result).toMatchObject({
		ok: false,
		message: 'Un pago de nómina se anula desde su liquidación'
	});
	expect(movements()).toHaveLength(1);
});

test("the run's Historial shows «Pago anulado» with the reason and both movements", async () => {
	const run = await paidRun();
	await annulPayment(db, annulForm(run), MANAGER);
	const entries = (await getRunTimeline(db, run.id, MANAGER))!;
	expect(entries.at(-1)).toMatchObject({
		action: 'PAYMENT_ANNULLED',
		reason: 'Se pagó a otra cuenta',
		paymentId: 1,
		reversalId: 2
	});
	expect(await getRunTimeline(db, 999, MANAGER)).toBeNull();
});
