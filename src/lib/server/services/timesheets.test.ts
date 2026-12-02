import { isHttpError } from '@sveltejs/kit';
import type { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { Actor } from '../actor';
import { actorWith, createFixture, MANAGER } from '../db/fixture';
import { openWeek, recordPayment, saveDraft } from './payroll';
import {
	clearEmployeeDay,
	clearOwnDay,
	getEmployeeHours,
	getOwnHours,
	getTeamWeek,
	saveEmployeePunch,
	saveOwnPunch,
	type Hours,
	type MissingDay
} from './timesheets';

const TODAY = '2026-07-31'; // a Friday

let fixture: ReturnType<typeof createFixture>;
let db: D1Database;
let database: DatabaseSync;
let ana: Actor;

// The hours of an employee and a day that exist.
function shown(hours: Hours | MissingDay | null): Hours {
	if (null === hours || 'missing' in hours) {
		throw new Error('No hours to show');
	}
	return hours;
}

// Another employee, on payroll from `start`.
async function hire(start: string, fields: Record<string, string> = {}): Promise<number> {
	const { employeeId } = await fixture.employee({ roles: ['WAREHOUSE'], start, ...fields });
	return Number(employeeId);
}

beforeEach(async () => {
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime(new Date(`${TODAY}T17:00:00Z`)); // noon in Bogotá
	fixture = createFixture();
	({ db, database } = fixture);
	ana = await fixture.employee({
		roles: ['WAREHOUSE'],
		full_name: 'Ana Pérez',
		position: 'Ventas',
		start: '2026-07-01'
	});
});

afterEach(() => {
	vi.useRealTimers();
});

// A punch as the dialog posts it: '07:02' is 7, 2, a.m.
function at(time: string) {
	const [hour, minute] = time.split(':').map(Number);
	return { hour: String(hour % 12 || 12), minute: String(minute), period: hour < 12 ? 'am' : 'pm' };
}

function timesheetEvents() {
	return database
		.prepare("select action, before, after from events where entity_type = 'TIMESHEET' order by id")
		.all();
}

test('the first punch of a day creates the row, the next ones edit it, each with its event', async () => {
	const morning = { work_date: TODAY, punch: 'morningIn', ...at('07:02') };
	expect(await saveOwnPunch(db, morning, ana)).toEqual({ ok: true });
	expect(await saveOwnPunch(db, { ...morning, punch: 'morningOut', ...at('12:01') }, ana)).toEqual({
		ok: true
	});
	const hours = shown(await getOwnHours(db, { date: TODAY }, ana));
	expect(hours.day.punches).toEqual({
		morningIn: '07:02',
		morningOut: '12:01',
		afternoonIn: null,
		afternoonOut: null
	});
	expect(hours.day.workedMinutes).toBe(299);
	const [created, edited] = timesheetEvents();
	expect(created).toMatchObject({ action: 'CREATED', before: null });
	expect(JSON.parse(String(edited.after))).toEqual({ morning_out: '12:01' });
});

test('correcting a punch logs only that punch, before and after', async () => {
	await saveOwnPunch(db, { work_date: TODAY, punch: 'morningIn', ...at('07:02') }, ana);
	await saveOwnPunch(db, { work_date: TODAY, punch: 'morningIn', ...at('06:58') }, ana);
	const edited = timesheetEvents()[1];
	expect(JSON.parse(String(edited.before))).toEqual({ morning_in: '07:02' });
	expect(JSON.parse(String(edited.after))).toEqual({ morning_in: '06:58' });
});

test('the punch goes to the actor’s employee, whatever employee the input names', async () => {
	const other = await hire('2026-07-01');
	const input = { work_date: TODAY, punch: 'morningIn', ...at('07:00'), employee_id: other };
	await saveOwnPunch(db, input, ana);
	expect(database.prepare('select employee_id from timesheets').all()).toEqual([
		{ employee_id: ana.employeeId }
	]);
});

test('a login with no employee can’t punch and has no hours to show', async () => {
	const noEmployee = actorWith('WAREHOUSE');
	const result = await saveOwnPunch(
		db,
		{ work_date: TODAY, punch: 'morningIn', ...at('07:00') },
		noEmployee
	);
	expect(result).toEqual({
		ok: false,
		message: 'Tu usuario no está vinculado a un empleado',
		errors: {}
	});
	expect(await getOwnHours(db, { date: TODAY }, noEmployee)).toBeNull();
});

test('a day not yet come, or outside the employment, is refused', async () => {
	const future = await saveOwnPunch(
		db,
		{ work_date: '2026-08-01', punch: 'morningIn', ...at('07:00') },
		ana
	);
	expect(future).toEqual({ ok: false, message: 'Ese día todavía no ha llegado', errors: {} });
	const before = await saveOwnPunch(
		db,
		{ work_date: '2026-06-30', punch: 'morningIn', ...at('07:00') },
		ana
	);
	expect(before).toEqual({
		ok: false,
		message: 'Ese día no hace parte de ningún período laboral',
		errors: {}
	});
});

test('any earlier day of the employment can be corrected: no date window', async () => {
	const result = await saveOwnPunch(
		db,
		{ work_date: '2026-07-01', punch: 'afternoonOut', ...at('17:00') },
		ana
	);
	expect(result).toEqual({ ok: true });
});

test('punches out of order are refused; the afternoon may start when the morning ends', async () => {
	await saveOwnPunch(db, { work_date: TODAY, punch: 'morningOut', ...at('12:00') }, ana);
	const early = await saveOwnPunch(
		db,
		{ work_date: TODAY, punch: 'morningIn', ...at('12:30') },
		ana
	);
	expect(early.ok).toBe(false);
	const back = await saveOwnPunch(
		db,
		{ work_date: TODAY, punch: 'afternoonIn', ...at('12:00') },
		ana
	);
	expect(back).toEqual({ ok: true });
});

test('12 a.m. is midnight, 12 p.m. noon, and blank minutes are :00', async () => {
	const midnight = { hour: '12', minute: '30', period: 'am' };
	const noon = { hour: '12', minute: '', period: 'pm' };
	await saveOwnPunch(db, { work_date: TODAY, punch: 'morningIn', ...midnight }, ana);
	await saveOwnPunch(db, { work_date: TODAY, punch: 'morningOut', ...noon }, ana);
	const hours = shown(await getOwnHours(db, { date: TODAY }, ana));
	expect(hours.day.punches).toMatchObject({ morningIn: '00:30', morningOut: '12:00' });
});

test('each field out of range is refused with its own message', async () => {
	const base = { work_date: TODAY, punch: 'morningIn', hour: '7', minute: '0', period: 'am' };
	const cases = [
		[{ hour: '13' }, 'Escribe la hora, de 1 a 12'],
		[{ hour: '' }, 'Escribe la hora, de 1 a 12'],
		[{ minute: '60' }, 'Escribe los minutos, de 0 a 59'],
		[{ period: undefined }, 'Escoge a.m. o p.m.']
	] as const;
	for (const [change, message] of cases) {
		expect(await saveOwnPunch(db, { ...base, ...change }, ana)).toEqual({
			ok: false,
			message,
			errors: {}
		});
	}
});

test('the week runs Monday to Sunday, the days after today marked as future', async () => {
	const hours = shown(await getOwnHours(db, { date: TODAY }, ana));
	expect(hours.employeeName).toBe('Ana Pérez');
	expect(hours.week.map((day) => [day.workDate, day.isFuture])).toEqual([
		['2026-07-27', false],
		['2026-07-28', false],
		['2026-07-29', false],
		['2026-07-30', false],
		['2026-07-31', false],
		['2026-08-01', true],
		['2026-08-02', true]
	]);
	const earlier = shown(await getOwnHours(db, { date: TODAY, week: '2026-07-22' }, ana));
	expect(earlier.week[0].workDate).toBe('2026-07-20');
});

test('the days before the hire are marked outside the employment', async () => {
	const hours = shown(await getOwnHours(db, { date: '2026-07-01', week: '2026-06-29' }, ana));
	expect(hours.day.isEmployed).toBe(true);
	expect(hours.week.map((day) => day.isEmployed)).toEqual([
		false,
		false,
		true,
		true,
		true,
		true,
		true
	]);
});

test('a future or malformed day is missing', async () => {
	for (const date of ['2026-08-01', 'ayer']) {
		expect(await getOwnHours(db, { date }, ana)).toEqual({ missing: 'day' });
		const input = { employeeId: ana.employeeId, date };
		expect(await getEmployeeHours(db, input, MANAGER)).toEqual({ missing: 'day' });
	}
});

test('a MANAGER logs a punch for the employee chosen in the selector, signed as the manager', async () => {
	const input = {
		employee_id: String(ana.employeeId),
		work_date: TODAY,
		punch: 'morningIn',
		...at('07:00')
	};
	expect(await saveEmployeePunch(db, input, MANAGER)).toEqual({ ok: true });
	expect(database.prepare('select employee_id, created_by from timesheets').all()).toEqual([
		{ employee_id: ana.employeeId, created_by: 'manager' }
	]);
	const hours = shown(
		await getEmployeeHours(db, { employeeId: ana.employeeId, date: TODAY }, MANAGER)
	);
	expect(hours.employeeName).toBe('Ana Pérez');
	expect(hours.day.punches.morningIn).toBe('07:00');
});

test('a MANAGER’s punch follows the same rules: no unknown employee, no day outside the employment', async () => {
	const base = { work_date: TODAY, punch: 'morningIn', ...at('07:00') };
	expect(await saveEmployeePunch(db, { ...base, employee_id: '999' }, MANAGER)).toEqual({
		ok: false,
		message: 'Escoge el empleado',
		errors: {}
	});
	const before = { ...base, employee_id: String(ana.employeeId), work_date: '2026-06-30' };
	expect(await saveEmployeePunch(db, before, MANAGER)).toEqual({
		ok: false,
		message: 'Ese día no hace parte de ningún período laboral',
		errors: {}
	});
});

test('only ADMIN and MANAGER see or log another employee’s hours; an unknown one is missing', async () => {
	const input = {
		employee_id: String(ana.employeeId),
		work_date: TODAY,
		punch: 'morningIn',
		...at('07:00')
	};
	const forbidden = await saveEmployeePunch(db, input, ana).catch((caught: unknown) => caught);
	expect(isHttpError(forbidden, 403)).toBe(true);
	expect(await getEmployeeHours(db, { employeeId: 999, date: TODAY }, MANAGER)).toBeNull();
});

test('clearing a day empties its four punches, keeps the row, and logs what they were', async () => {
	const day = { work_date: TODAY };
	await saveOwnPunch(db, { ...day, punch: 'morningIn', ...at('07:02') }, ana);
	await saveOwnPunch(db, { ...day, punch: 'morningOut', ...at('12:01') }, ana);
	expect(await clearOwnDay(db, day, ana)).toEqual({ ok: true });
	const hours = shown(await getOwnHours(db, { date: TODAY }, ana));
	expect(hours.day.punches).toEqual({
		morningIn: null,
		morningOut: null,
		afternoonIn: null,
		afternoonOut: null
	});
	expect(database.prepare('select count(*) as rows from timesheets').get()).toEqual({ rows: 1 });
	expect(timesheetEvents().at(-1)).toEqual({
		action: 'CLEARED',
		before: JSON.stringify({ morning_in: '07:02', morning_out: '12:01' }),
		after: JSON.stringify({ morning_in: null, morning_out: null })
	});
	// A day with nothing to clear writes nothing.
	expect(await clearOwnDay(db, { work_date: '2026-07-30' }, ana)).toEqual({ ok: true });
	expect(timesheetEvents()).toHaveLength(3);
});

test('clearing follows the punch rules: own day only, and no day outside the employment', async () => {
	await saveOwnPunch(db, { work_date: TODAY, punch: 'morningIn', ...at('07:00') }, ana);
	// Another employee's id in the input is ignored: it's always the actor's own day.
	await clearOwnDay(db, { work_date: TODAY, employee_id: '999' }, ana);
	expect(shown(await getOwnHours(db, { date: TODAY }, ana)).day.punches.morningIn).toBeNull();
	expect(await clearOwnDay(db, { work_date: '2026-06-30' }, ana)).toEqual({
		ok: false,
		message: 'Ese día no hace parte de ningún período laboral',
		errors: {}
	});
	expect(await clearOwnDay(db, { work_date: '2026-08-01' }, ana)).toEqual({
		ok: false,
		message: 'Ese día todavía no ha llegado',
		errors: {}
	});
});

test('a MANAGER clears a day of the employee chosen in the selector; no one else can', async () => {
	const input = { employee_id: String(ana.employeeId), work_date: TODAY };
	await saveEmployeePunch(db, { ...input, punch: 'morningIn', ...at('07:00') }, MANAGER);
	expect(await clearEmployeeDay(db, input, MANAGER)).toEqual({ ok: true });
	const hours = shown(
		await getEmployeeHours(db, { employeeId: ana.employeeId, date: TODAY }, MANAGER)
	);
	expect(hours.day.punches.morningIn).toBeNull();
	expect(await clearEmployeeDay(db, { ...input, employee_id: '999' }, MANAGER)).toEqual({
		ok: false,
		message: 'Escoge el empleado',
		errors: {}
	});
	const forbidden = await clearEmployeeDay(db, input, ana).catch((caught: unknown) => caught);
	expect(isHttpError(forbidden, 403)).toBe(true);
});

// The employee's week settled through Nómina as the screen proposes it: saved as a draft, or paid.
async function settle(employeeId: number | null, periodStart: string, status: 'DRAFT' | 'PAID') {
	const draft = (await openWeek(db, { employeeId, week: periodStart }, MANAGER))?.draft ?? null;
	if (null === draft) {
		throw new Error(`No draft for ${periodStart}`);
	}
	const quantities = draft.earnings.flatMap(({ concept, qty }) =>
		null === qty ? [] : [[concept, String(qty)]]
	);
	const form = {
		employee_id: String(employeeId),
		period_start: periodStart,
		week_number: String(draft.weekNumber),
		payment_date: draft.paymentDate,
		...Object.fromEntries(quantities),
		NON_SALARY_BONUS: '0',
		LOANS: '0',
		OTHER: '0'
	};
	const result =
		'PAID' === status
			? await recordPayment(db, { ...form, payment_method: 'CASH' }, MANAGER)
			: await saveDraft(db, form, MANAGER);
	if (!result.ok) {
		throw new Error(result.message);
	}
}

test("a PAID settlement locks the employee's punches in its extra-hours range, for every role", async () => {
	// Monday 27 July: its extra hours run from Saturday 25 to Friday 31, today.
	await saveOwnPunch(db, { work_date: TODAY, punch: 'morningIn', ...at('07:00') }, ana);
	await settle(ana.employeeId, '2026-07-27', 'PAID');
	const locked = {
		ok: false,
		message: 'Ese día ya se pagó en la nómina: no se puede cambiar',
		errors: {}
	};
	const punch = { work_date: TODAY, punch: 'morningOut', ...at('12:00') };
	expect(await saveOwnPunch(db, punch, ana)).toEqual(locked);
	expect(await clearOwnDay(db, { work_date: TODAY }, ana)).toEqual(locked);
	const forAna = { employee_id: String(ana.employeeId) };
	expect(await saveEmployeePunch(db, { ...punch, ...forAna }, MANAGER)).toEqual(locked);
	expect(await clearEmployeeDay(db, { work_date: TODAY, ...forAna }, MANAGER)).toEqual(locked);
	// The day before the range is still the previous settlement's, which isn't paid.
	const friday24 = { work_date: '2026-07-24', punch: 'morningIn', ...at('07:00') };
	expect(await saveOwnPunch(db, friday24, ana)).toEqual({ ok: true });
	const hours = shown(await getOwnHours(db, { date: TODAY }, ana));
	const paidPeriods = hours.week.map(({ workDate, paidPeriod }) => [workDate, paidPeriod?.start]);
	expect(paidPeriods).toEqual([
		['2026-07-27', '2026-07-27'],
		['2026-07-28', '2026-07-27'],
		['2026-07-29', '2026-07-27'],
		['2026-07-30', '2026-07-27'],
		['2026-07-31', '2026-07-27'],
		['2026-08-01', undefined],
		['2026-08-02', undefined]
	]);
});

test("a draft locks nothing, and another employee's payment doesn't lock anyone else's days", async () => {
	await settle(ana.employeeId, '2026-07-27', 'DRAFT');
	const otherId = await hire('2026-07-01');
	await settle(otherId, '2026-07-27', 'PAID');
	const punch = { work_date: TODAY, punch: 'morningIn', ...at('07:00') };
	expect(await saveOwnPunch(db, punch, ana)).toEqual({ ok: true });
	expect(await clearOwnDay(db, { work_date: TODAY }, ana)).toEqual({ ok: true });
});

test('the team week has everyone employed that week, by name, with seven days of punches', async () => {
	await hire('2026-08-03'); // starts the week after
	const carlos = await hire('2026-07-29', { full_name: 'Carlos Vélez' });
	await saveEmployeePunch(
		db,
		{ employee_id: String(carlos), work_date: '2026-07-29', punch: 'morningIn', ...at('06:30') },
		MANAGER
	);
	const { weekStart, team } = await getTeamWeek(db, {}, MANAGER);
	expect(weekStart).toBe('2026-07-27');
	expect(team.map((member) => member.employeeId)).toEqual([ana.employeeId, carlos]);
	expect(team[1].days).toHaveLength(7);
	expect(team[1].days[2]).toEqual({
		workDate: '2026-07-29',
		punches: { morningIn: '06:30', morningOut: null, afternoonIn: null, afternoonOut: null }
	});
});

// The week of Monday 2026-07-20, Independence Day: one figure per settlement hours concept. Regular
// hours are the worked ones no hours row pays in full, the night surcharge's included.
test("the team week sums each employee's hours per settlement concept, in its order", async () => {
	const punches = [
		['2026-07-20', 'morningIn', '08:00'], // holiday 9h: 7 recargo festivo, 2 holiday overtime
		['2026-07-20', 'morningOut', '12:00'],
		['2026-07-20', 'afternoonIn', '13:00'],
		['2026-07-20', 'afternoonOut', '18:00'],
		['2026-07-21', 'morningIn', '08:00'], // 8h: 7 regular, 1 overtime
		['2026-07-21', 'morningOut', '12:00'],
		['2026-07-21', 'afternoonIn', '13:00'],
		['2026-07-21', 'afternoonOut', '17:00'],
		['2026-07-25', 'afternoonIn', '14:00'], // 8h: 7 regular (2 of them night), 1 night overtime
		['2026-07-25', 'afternoonOut', '22:00'],
		['2026-07-26', 'morningIn', '09:00'] // no clock-out yet: nothing counts
	];
	for (const [workDate, punch, time] of punches) {
		await saveOwnPunch(db, { work_date: workDate, punch, ...at(time) }, ana);
	}
	const { team } = await getTeamWeek(db, { week: '2026-07-22' }, MANAGER);
	expect(team[0].hours).toEqual([
		{ concept: 'REGULAR', minutes: 14 * 60 },
		{ concept: 'NIGHT_SURCHARGE', minutes: 2 * 60 },
		{ concept: 'HOLIDAY_SURCHARGE', minutes: 7 * 60 },
		{ concept: 'HOLIDAY_NIGHT_SURCHARGE', minutes: 0 },
		{ concept: 'OVERTIME_DAY', minutes: 60 },
		{ concept: 'OVERTIME_NIGHT', minutes: 60 },
		{ concept: 'HOLIDAY_OVERTIME_DAY', minutes: 2 * 60 },
		{ concept: 'HOLIDAY_OVERTIME_NIGHT', minutes: 0 }
	]);
	expect(team[0]).not.toHaveProperty('overtimeMinutes');
});

test('only ADMIN and MANAGER see the team week', async () => {
	const forbidden = await getTeamWeek(db, {}, ana).catch((caught: unknown) => caught);
	expect(isHttpError(forbidden, 403)).toBe(true);
});
