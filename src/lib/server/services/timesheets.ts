// Hours punches: four a day per employee, typed by hand, never taken from the clock. One's own
// punches always go to the actor's employee, never one sent by the client; only ADMIN and MANAGER
// pick the employee, through the selector.

import { z } from 'zod';
import { addDays, dialTimeShape, getTodaysDate, getWeekStart, toClockTime } from '$lib/datetime';
import { getExtraHoursRange, type HourConcept } from '$lib/payroll';
import { POLICIES } from '$lib/roles';
import { requireRole, type Actor } from '../actor';
import { auditedInsert, auditedUpdate } from '../audit';
import { messageRefusal, type SaveResult } from '../result';
import { countWorkedMinutes, deriveOvertime, type OvertimeMinutes } from '../overtime';
import { employmentSchema } from './employees';
import { readSettings, type SettingValues } from './settings';

const PUNCH_COLUMNS = {
	morningIn: 'morning_in',
	morningOut: 'morning_out',
	afternoonIn: 'afternoon_in',
	afternoonOut: 'afternoon_out'
} as const;

export type Punch = keyof typeof PUNCH_COLUMNS;
export type Punches = Record<Punch, string | null>;

export type TimesheetDay = {
	workDate: string;
	punches: Punches;
	workedMinutes: number;
	// The salary period of the PAID settlement that paid the day, or null: a paid day is locked.
	paidPeriod: PaidPeriod | null;
	isFuture: boolean;
	// Inside one of the employee's employment periods: outside them, no punch is taken.
	isEmployed: boolean;
};

export type PaidPeriod = { start: string; end: string };

type Period = z.infer<typeof employmentSchema>[number];
type HoursEmployee = { id: number; fullName: string; employment: Period[] };
export type Hours = {
	employeeId: number;
	employeeName: string;
	day: TimesheetDay;
	week: TimesheetDay[];
};
type TimesheetRow = Punches & { id: number; workDate: string };

const NO_PUNCHES: Punches = {
	morningIn: null,
	morningOut: null,
	afternoonIn: null,
	afternoonOut: null
};
const DAYS_PER_WEEK = 7;

// Only the periods matter here; the rest of the attributes (salary) never leaves employees.ts.
const employmentAttributesSchema = z.object({ employment: employmentSchema });

const punchKeys = Object.keys(PUNCH_COLUMNS) as [Punch, ...Punch[]];
// Stored as `HH:MM`.
const saveSchema = z
	.object({
		work_date: z.iso.date('Escoge el día'),
		punch: z.enum(punchKeys),
		...dialTimeShape
	})
	.transform(({ hour, minute, period, ...rest }) => ({
		...rest,
		time: toClockTime({ hour, minute, period })
	}));

const dateSchema = z.iso.date();
const employeeIdSchema = z.coerce.number().int().positive();
const employeeChoiceSchema = z.object({ employee_id: employeeIdSchema });

const NO_EMPLOYEE = messageRefusal('Tu usuario no está vinculado a un empleado');
const OUT_OF_ORDER = messageRefusal(
	'Las marcas deben ir en orden: inicio y finalización de la mañana, luego de la tarde'
);

async function findEmployee(db: D1Database, id: number | null): Promise<HoursEmployee | null> {
	if (null === id) {
		return null;
	}
	const row = await db
		.prepare(
			`select employees.id, contacts.full_name, employees.attributes
			from employees join contacts on contacts.id = employees.contact_id where employees.id = ?`
		)
		.bind(id)
		.first<{ id: number; full_name: string; attributes: string }>();
	if (null === row) {
		return null;
	}
	const { employment } = employmentAttributesSchema.parse(JSON.parse(row.attributes));
	return { id: row.id, fullName: row.full_name, employment };
}

function isWithinEmployment(employment: Period[], date: string): boolean {
	return employment.some(
		(period) => period.start <= date && (null === period.end || date <= period.end)
	);
}

// The employee's PAID settlements that may cover `dates`. An extra-hours range runs from
// period_start − 2 to period_start + 4, so a day is covered by a period_start from 4 days before
// it to 2 days after. Only the employee's own: another's payment locks no one else's hours.
async function findPaidPeriods(
	db: D1Database,
	employeeId: number,
	dates: string[]
): Promise<PaidPeriod[]> {
	const { results } = await db
		.prepare(
			`select period_start as start, period_end as end from payroll_runs
			where employee_id = ? and status = 'PAID' and period_start between ? and ?`
		)
		.bind(employeeId, addDays(dates[0], -4), addDays(dates.at(-1)!, 2))
		.all<PaidPeriod>();
	return results;
}

/** The period whose settlement paid `workDate`: its extra-hours range covers the day. */
function findPaidPeriod(periods: PaidPeriod[], workDate: string): PaidPeriod | null {
	const covers = ({ start }: PaidPeriod) => {
		const range = getExtraHoursRange(start);
		return range.start <= workDate && workDate <= range.end;
	};
	return periods.find(covers) ?? null;
}

const SELECT_ROWS = `select id, work_date as workDate, morning_in as morningIn, morning_out as morningOut,
	afternoon_in as afternoonIn, afternoon_out as afternoonOut from timesheets`;

async function findRows(
	db: D1Database,
	employeeId: number,
	dates: string[]
): Promise<TimesheetRow[]> {
	const { results } = await db
		.prepare(`${SELECT_ROWS} where employee_id = ? and work_date between ? and ?`)
		.bind(employeeId, dates[0], dates.at(-1))
		.all<TimesheetRow>();
	return results;
}

async function buildDays(
	db: D1Database,
	{ id: employeeId, employment }: HoursEmployee,
	dates: string[]
): Promise<TimesheetDay[]> {
	const [rows, paidPeriods] = await Promise.all([
		findRows(db, employeeId, dates),
		findPaidPeriods(db, employeeId, dates)
	]);
	const today = getTodaysDate();
	return dates.map((workDate) => {
		const row = rows.find((candidate) => workDate === candidate.workDate);
		const punches: Punches = { ...NO_PUNCHES, ...pickPunches(row) };
		return {
			workDate,
			punches,
			workedMinutes: countWorkedMinutes(punches),
			paidPeriod: findPaidPeriod(paidPeriods, workDate),
			isFuture: workDate > today,
			isEmployed: isWithinEmployment(employment, workDate)
		};
	});
}

function pickPunches(row: TimesheetRow | undefined): Partial<Punches> {
	if (undefined === row) {
		return {};
	}
	const { morningIn, morningOut, afternoonIn, afternoonOut } = row;
	return { morningIn, morningOut, afternoonIn, afternoonOut };
}

type HoursInput = { date: string; week?: string | null };

/** The day asked for is malformed or in the future. */
export type MissingDay = { missing: 'day' };

/**
 * The actor's own day and the week shown under it (the day's week unless `week` names another).
 * Null when the login has no employee: it can't punch.
 */
export async function getOwnHours(
	db: D1Database,
	input: HoursInput,
	actor: Actor | null
): Promise<Hours | MissingDay | null> {
	requireRole(actor, POLICIES.anyLogin);
	const employee = await findEmployee(db, actor.employeeId);
	return null === employee ? null : buildHours(db, employee, input);
}

/** Any employee's day and week, for ADMIN and MANAGER. Null for an unknown employee. */
export async function getEmployeeHours(
	db: D1Database,
	input: HoursInput & { employeeId: unknown },
	actor: Actor | null
): Promise<Hours | MissingDay | null> {
	requireRole(actor, POLICIES.everyonesHours);
	const id = employeeIdSchema.safeParse(input.employeeId);
	const employee = id.success ? await findEmployee(db, id.data) : null;
	return null === employee ? null : buildHours(db, employee, input);
}

async function buildHours(
	db: D1Database,
	employee: HoursEmployee,
	input: HoursInput
): Promise<Hours | MissingDay> {
	const date = dateSchema.safeParse(input.date);
	if (!date.success || date.data > getTodaysDate()) {
		return { missing: 'day' };
	}
	const weekStart = getWeekStart(dateSchema.catch(date.data).parse(input.week ?? date.data));
	const weekDates = Array.from({ length: DAYS_PER_WEEK }, (_, offset) =>
		addDays(weekStart, offset)
	);
	const [[day], week] = await Promise.all([
		buildDays(db, employee, [date.data]),
		buildDays(db, employee, weekDates)
	]);
	return { employeeId: employee.id, employeeName: employee.fullName, day, week };
}

// Within a block the clock-out comes after the clock-in; between blocks, the afternoon may start
// the minute the morning ends. `HH:MM` strings compare in time order.
function arePunchesInOrder(punches: Punches): boolean {
	const present = Object.values(punches).filter((time) => null !== time);
	const isSorted = present.every((time, i) => 0 === i || time >= present[i - 1]);
	const isForward = (clockIn: string | null, clockOut: string | null) =>
		null === clockIn || null === clockOut || clockOut > clockIn;
	return (
		isSorted &&
		isForward(punches.morningIn, punches.morningOut) &&
		isForward(punches.afternoonIn, punches.afternoonOut)
	);
}

async function findRefusal(
	db: D1Database,
	employee: HoursEmployee,
	workDate: string
): Promise<string | null> {
	if (workDate > getTodaysDate()) {
		return 'Ese día todavía no ha llegado';
	}
	if (!isWithinEmployment(employee.employment, workDate)) {
		return 'Ese día no hace parte de ningún período laboral';
	}
	const paidPeriods = await findPaidPeriods(db, employee.id, [workDate]);
	if (null !== findPaidPeriod(paidPeriods, workDate)) {
		return 'Ese día ya se pagó en la nómina: no se puede cambiar';
	}
	return null;
}

type PunchChange = { employee: HoursEmployee; workDate: string; punch: Punch; time: string };

function writeStatements(
	db: D1Database,
	actor: Actor,
	{ row, ...change }: PunchChange & { row: TimesheetRow | null }
) {
	const column = PUNCH_COLUMNS[change.punch];
	if (null === row) {
		const values = {
			employee_id: change.employee.id,
			work_date: change.workDate,
			[column]: change.time
		};
		return auditedInsert(db, { table: 'timesheets', entityType: 'TIMESHEET', actor, values });
	}
	return auditedUpdate(db, {
		table: 'timesheets',
		entityType: 'TIMESHEET',
		actor,
		id: row.id,
		current: { [column]: row[change.punch] },
		changes: { [column]: change.time }
	});
}

async function savePunch(db: D1Database, actor: Actor, change: PunchChange): Promise<SaveResult> {
	const refusal = await findRefusal(db, change.employee, change.workDate);
	if (null !== refusal) {
		return messageRefusal(refusal);
	}
	const [row = null] = await findRows(db, change.employee.id, [change.workDate]);
	if (
		!arePunchesInOrder({
			...NO_PUNCHES,
			...pickPunches(row ?? undefined),
			[change.punch]: change.time
		})
	) {
		return OUT_OF_ORDER;
	}
	const statements = writeStatements(db, actor, { ...change, row });
	if (0 < statements.length) {
		await db.batch(statements);
	}
	return { ok: true };
}

/** Records or corrects one of the actor's own punches on `work_date`. */
export async function saveOwnPunch(
	db: D1Database,
	input: unknown,
	actor: Actor | null
): Promise<SaveResult> {
	requireRole(actor, POLICIES.anyLogin);
	const parsed = saveSchema.safeParse(input);
	if (!parsed.success) {
		return messageRefusal(parsed.error.issues[0].message);
	}
	const employee = await findEmployee(db, actor.employeeId);
	if (null === employee) {
		return NO_EMPLOYEE;
	}
	const { work_date, punch, time } = parsed.data;
	return savePunch(db, actor, { employee, workDate: work_date, punch, time });
}

/** Records or corrects a punch of the employee in `employee_id`, for ADMIN and MANAGER. */
export async function saveEmployeePunch(
	db: D1Database,
	input: unknown,
	actor: Actor | null
): Promise<SaveResult> {
	requireRole(actor, POLICIES.everyonesHours);
	const parsed = saveSchema.safeParse(input);
	if (!parsed.success) {
		return messageRefusal(parsed.error.issues[0].message);
	}
	const choice = employeeChoiceSchema.safeParse(input);
	const employee = choice.success ? await findEmployee(db, choice.data.employee_id) : null;
	if (null === employee) {
		return messageRefusal('Escoge el empleado');
	}
	const { work_date, punch, time } = parsed.data;
	return savePunch(db, actor, { employee, workDate: work_date, punch, time });
}

const clearSchema = z.object({ work_date: z.iso.date('Escoge el día') });

type DayChoice = { employee: HoursEmployee; workDate: string };

// A punch on the wrong day is undone by clearing the day: the row stays with its four punches
// null, and its `CLEARED` event keeps what they were. Same refusals as correcting a punch.
async function clearDay(
	db: D1Database,
	actor: Actor,
	{ employee, workDate }: DayChoice
): Promise<SaveResult> {
	const refusal = await findRefusal(db, employee, workDate);
	if (null !== refusal) {
		return messageRefusal(refusal);
	}
	const [row = null] = await findRows(db, employee.id, [workDate]);
	if (null === row) {
		return { ok: true };
	}
	const statements = auditedUpdate(db, {
		table: 'timesheets',
		entityType: 'TIMESHEET',
		actor,
		id: row.id,
		current: Object.fromEntries(punchKeys.map((punch) => [PUNCH_COLUMNS[punch], row[punch]])),
		changes: Object.fromEntries(punchKeys.map((punch) => [PUNCH_COLUMNS[punch], null])),
		action: 'CLEARED'
	});
	if (0 < statements.length) {
		await db.batch(statements);
	}
	return { ok: true };
}

/** Clears the four punches of one of the actor's own days. */
export async function clearOwnDay(
	db: D1Database,
	input: unknown,
	actor: Actor | null
): Promise<SaveResult> {
	requireRole(actor, POLICIES.anyLogin);
	const parsed = clearSchema.safeParse(input);
	if (!parsed.success) {
		return messageRefusal(parsed.error.issues[0].message);
	}
	const employee = await findEmployee(db, actor.employeeId);
	if (null === employee) {
		return NO_EMPLOYEE;
	}
	return clearDay(db, actor, { employee, workDate: parsed.data.work_date });
}

/** Clears the four punches of a day of the employee in `employee_id`, for ADMIN and MANAGER. */
export async function clearEmployeeDay(
	db: D1Database,
	input: unknown,
	actor: Actor | null
): Promise<SaveResult> {
	requireRole(actor, POLICIES.everyonesHours);
	const parsed = clearSchema.safeParse(input);
	if (!parsed.success) {
		return messageRefusal(parsed.error.issues[0].message);
	}
	const choice = employeeChoiceSchema.safeParse(input);
	const employee = choice.success ? await findEmployee(db, choice.data.employee_id) : null;
	if (null === employee) {
		return messageRefusal('Escoge el empleado');
	}
	return clearDay(db, actor, { employee, workDate: parsed.data.work_date });
}

export type TeamMember = {
	employeeId: number;
	fullName: string;
	position: string;
	days: TeamDay[];
	hours: TeamHours[];
};

/** A week's figure for one settlement hours concept, or for the regular hours. */
export type TeamHours = { concept: 'REGULAR' | HourConcept; minutes: number };

type TeamDay = { workDate: string; punches: Punches };

// What the week's totals read: the derivation's parameters and the holidays.
const OVERTIME_SETTINGS = [
	'PAYROLL_ORDINARY_HOURS_PER_DAY',
	'PAYROLL_NIGHT_START',
	'PAYROLL_NIGHT_END',
	'PAYROLL_HOLIDAYS'
] as const;
type OvertimeSettings = SettingValues<(typeof OVERTIME_SETTINGS)[number]>;

// The settlement's hours rows, in its order, each with the derivation's row it comes from.
const HOUR_ROWS: [HourConcept, keyof OvertimeMinutes][] = [
	['NIGHT_SURCHARGE', 'nightSurcharge'],
	['HOLIDAY_SURCHARGE', 'daytimeHolidaySurcharge'],
	['HOLIDAY_NIGHT_SURCHARGE', 'nightHolidaySurcharge'],
	['OVERTIME_DAY', 'daytimeOvertime'],
	['OVERTIME_NIGHT', 'nightOvertime'],
	['HOLIDAY_OVERTIME_DAY', 'daytimeHolidayOvertime'],
	['HOLIDAY_OVERTIME_NIGHT', 'nightHolidayOvertime']
];

/**
 * The week's minutes per hours row, and its regular hours: the worked ones no row pays in full.
 * The night surcharge pays only the surcharge, so its hours stay regular too.
 */
function sumWeekHours(days: TeamDay[], settings: OvertimeSettings): TeamHours[] {
	let workedMinutes = 0;
	const rows = HOUR_ROWS.map(([concept]) => ({ concept, minutes: 0 }));
	for (const { workDate, punches } of days) {
		const isHoliday = settings.PAYROLL_HOLIDAYS.some((holiday) => workDate === holiday.date);
		const derived = deriveOvertime({ workDate, ...punches }, isHoliday, settings);
		workedMinutes += countWorkedMinutes(punches);
		HOUR_ROWS.forEach(([, row], index) => (rows[index].minutes += derived[row]));
	}
	const paidInFull = rows.reduce(
		(sum, row) => ('NIGHT_SURCHARGE' === row.concept ? sum : sum + row.minutes),
		0
	);
	return [{ concept: 'REGULAR', minutes: workedMinutes - paidInFull }, ...rows];
}

// Position and periods only: the salary never leaves employees.ts.
const teamAttributesSchema = z.object({ position: z.string(), employment: employmentSchema });

function overlapsWeek(employment: Period[], weekDates: string[]): boolean {
	const [first, last] = [weekDates[0], weekDates.at(-1)!];
	return employment.some(
		(period) => period.start <= last && (null === period.end || first <= period.end)
	);
}

async function findTeam(db: D1Database, weekDates: string[]) {
	const { results } = await db
		.prepare(
			`select employees.id, contacts.full_name, employees.attributes
			from employees join contacts on contacts.id = employees.contact_id`
		)
		.all<{ id: number; full_name: string; attributes: string }>();
	return results
		.map((row) => ({ ...row, attributes: teamAttributesSchema.parse(JSON.parse(row.attributes)) }))
		.filter((row) => overlapsWeek(row.attributes.employment, weekDates))
		.sort((first, second) => first.full_name.localeCompare(second.full_name, 'es'));
}

type TeamRow = TimesheetRow & { employeeId: number };

async function findWeekRows(db: D1Database, weekDates: string[]): Promise<TeamRow[]> {
	const { results } = await db
		.prepare(
			`select employee_id as employeeId, work_date as workDate, morning_in as morningIn,
			morning_out as morningOut, afternoon_in as afternoonIn, afternoon_out as afternoonOut
			from timesheets where work_date between ? and ?`
		)
		.bind(weekDates[0], weekDates.at(-1))
		.all<TeamRow>();
	return results;
}

type TeamWeek = { weekDates: string[]; rows: TeamRow[]; settings: OvertimeSettings };

function buildTeamMember(
	member: Awaited<ReturnType<typeof findTeam>>[number],
	{ weekDates, rows, settings }: TeamWeek
): TeamMember {
	const days = weekDates.map((workDate) => {
		const row = rows.find((each) => member.id === each.employeeId && workDate === each.workDate);
		return { workDate, punches: { ...NO_PUNCHES, ...pickPunches(row) } };
	});
	return {
		employeeId: member.id,
		fullName: member.full_name,
		position: member.attributes.position,
		days,
		hours: sumWeekHours(days, settings)
	};
}

/**
 * Everyone employed at some point of the week (`week` is any of its dates; this week by default),
 * each with the seven days' punches and the week's minutes per settlement hours concept. Read-only:
 * there's nothing to approve.
 */
export async function getTeamWeek(
	db: D1Database,
	input: { week?: string | null },
	actor: Actor | null
): Promise<{ weekStart: string; team: TeamMember[] }> {
	requireRole(actor, POLICIES.everyonesHours);
	const today = getTodaysDate();
	const weekStart = getWeekStart(dateSchema.catch(today).parse(input.week ?? today));
	const weekDates = Array.from({ length: DAYS_PER_WEEK }, (_, offset) =>
		addDays(weekStart, offset)
	);
	const [team, rows, settings] = await Promise.all([
		findTeam(db, weekDates),
		findWeekRows(db, weekDates),
		readSettings(db, OVERTIME_SETTINGS)
	]);
	return {
		weekStart,
		team: team.map((member) => buildTeamMember(member, { weekDates, rows, settings }))
	};
}
