// Weekly settlements, one employee at a time, for ADMIN and MANAGER. While it's a draft, opening
// and saving recalculate it: the seven hours rows from the hours log, every amount from the current
// settings and salary. Opening only shows it; saving writes it with the snapshots of that moment,
// final once the payment is recorded (PAID).

import { z } from 'zod';
import { addDays, getTodaysDate, getWeekStart } from '$lib/datetime';
import { SETTINGS } from '$lib/settings';
import { POLICIES } from '$lib/roles';
import { requireRole, type Actor } from '../actor';
import { auditedInsert, auditedUpdate, type Row } from '../audit';
import { invalid, messageRefusal, type SaveResult } from '../result';
import {
	deriveOvertime,
	HOUR_ROW_SOURCES,
	type DayPunches,
	type OvertimeMinutes
} from '../overtime';
import {
	calculateSettlement,
	getExtraHoursRange,
	parsePesos,
	parseQuantity,
	roundToMinute,
	type DeductionConcept,
	type EarningConcept,
	type HourConcept,
	type PayrollParameters,
	type QuantityConcept
} from '$lib/payroll';
import {
	readMovementAttributes,
	movementStatements,
	PAYMENT_METHODS,
	type Movement,
	type PaymentMethod
} from './cash';
import { getEmployee, listEmployees, type Employee } from './employees';
import { readNotes, type Note } from './notes';
import {
	COMPANY_SETTINGS,
	readSettings,
	type CompanySettings,
	type SettingValues
} from './settings';

// Everything the calculation and the derivation read: `settings_snapshot` keeps exactly these.
const PAYROLL_SETTINGS = [
	'PAYROLL_DAYS_PER_MONTH',
	'PAYROLL_HOURS_PER_MONTH',
	'PAYROLL_TRANSPORT_ALLOWANCE',
	'PAYROLL_HOLIDAY_SURCHARGE_FACTOR',
	'PAYROLL_HOLIDAY_NIGHT_SURCHARGE_FACTOR',
	'PAYROLL_HOLIDAY_OVERTIME_DAY_FACTOR',
	'PAYROLL_HOLIDAY_OVERTIME_NIGHT_FACTOR',
	'PAYROLL_OVERTIME_DAY_FACTOR',
	'PAYROLL_OVERTIME_NIGHT_FACTOR',
	'PAYROLL_NIGHT_SURCHARGE_FACTOR',
	'PAYROLL_PENSION_RATE',
	'PAYROLL_HEALTH_RATE',
	'PAYROLL_ORDINARY_HOURS_PER_DAY',
	'PAYROLL_NIGHT_START',
	'PAYROLL_NIGHT_END',
	'PAYROLL_HOLIDAYS'
] as const;
type PayrollSettings = SettingValues<(typeof PAYROLL_SETTINGS)[number]>;

// Each hours row and the derivation's row it comes from.
const DERIVED_ROWS = Object.fromEntries(HOUR_ROW_SOURCES) as Record<
	HourConcept,
	keyof OvertimeMinutes
>;
const HOUR_CONCEPTS = Object.keys(DERIVED_ROWS) as HourConcept[];
const EARNING_CONCEPTS = [
	'DAYS_WORKED',
	'SUNDAY_REST',
	'HOLIDAY_SURCHARGE',
	'HOLIDAY_NIGHT_SURCHARGE',
	'HOLIDAY_OVERTIME_DAY',
	'HOLIDAY_OVERTIME_NIGHT',
	'OVERTIME_DAY',
	'OVERTIME_NIGHT',
	'NIGHT_SURCHARGE',
	'TRANSPORT_ALLOWANCE',
	'NON_SALARY_BONUS'
] as const satisfies readonly EarningConcept[];
const QUANTITY_CONCEPTS = EARNING_CONCEPTS.filter(
	(concept): concept is QuantityConcept => 'NON_SALARY_BONUS' !== concept
);
const DEDUCTION_CONCEPTS = [
	'PENSION',
	'HEALTH',
	'LOANS',
	'OTHER'
] as const satisfies readonly DeductionConcept[];

// Hours rows are whole minutes, kept as hours: shown with two decimals, which map back to the
// exact minute, so an untouched row never reads as corrected.
const MINUTES_PER_HOUR = 60;
const DAYS_PER_PERIOD = 6; // Monday to Saturday

const earningsSchema = z.array(
	z.object({
		concept: z.enum(EARNING_CONCEPTS),
		qty: z.number().nonnegative().optional(),
		derived_qty: z.number().nonnegative().optional(),
		amount: z.number().int().nonnegative()
	})
);
const deductionsSchema = z.array(
	z.object({
		concept: z.enum(DEDUCTION_CONCEPTS),
		amount: z.number().int().nonnegative(),
		description: z.string().min(1).optional()
	})
);

// A settlement's lines as stored, and its totals.
type Computed = {
	earnings: z.infer<typeof earningsSchema>;
	deductions: z.infer<typeof deductionsSchema>;
	totalEarnings: number;
	totalDeductions: number;
	netPay: number;
};
type StoredEarning = Computed['earnings'][number];

// Each setting as `settings` stores it, TEXT, so its own key's schema reads it back.
const snapshotSchema = z.object(
	Object.fromEntries(PAYROLL_SETTINGS.map((key) => [key, SETTINGS[key].schema]))
);

export type EarningRow = {
	concept: EarningConcept;
	qty: number | null;
	// Hours rows only: the hours log's value, shown next to a corrected `qty`.
	derivedQty: number | null;
	amount: number;
};
export type DeductionRow = {
	concept: DeductionConcept;
	amount: number;
	description: string | null;
};

export type Draft = {
	employeeId: number;
	status: 'DRAFT' | 'PAID';
	isSaved: boolean;
	weekNumber: number;
	// The number the proposal added one to; null when it's 1: the first of the year.
	previousWeekNumber: number | null;
	paymentDate: string;
	earnings: EarningRow[];
	deductions: DeductionRow[];
	totalEarnings: number;
	totalDeductions: number;
	netPay: number;
	// What the screen recalculates with as it's typed, the same way saving does.
	monthlySalary: number;
	parameters: PayrollParameters;
	// Pre-fills «Cuenta» for a transfer.
	employeeBankAccount: string | null;
	// Paid only: the movement recorded, and who the settlement was for when it was paid.
	payment: Payment | null;
	// The saved settlement's run, null until the first save: notas are written on it.
	runId: number | null;
	// «Notas internas» newest first; none until the run exists. The slip never prints them.
	notes: Note[];
};

export type Payment = {
	method: PaymentMethod;
	amount: number;
	movementDate: string;
	bankAccount: string | null;
	// «¿Cuál medio de pago?», when the method is OTHER.
	otherMethod: string | null;
	recordedBy: string;
	// The snapshot the receipt prints, as it was when the settlement was created.
	employeeName: string;
	employeeIdNumber: string;
	employeePosition: string | null;
	preparedBy: string;
};

type Period = {
	periodStart: string;
	periodEnd: string;
	extraHours: { start: string; end: string };
};

/** A settlement without its notas: everything the receipt may print. */
type PrintedDraft = Omit<Draft, 'notes'>;

type OpenedWeek<Settlement> = Period & {
	employees: { id: number; fullName: string; position: string }[];
	draft: Settlement | null;
};

export type PayrollWeek = OpenedWeek<Draft>;

// What a draft keeps between saves: the quantities, the three typed amounts and their descriptions.
type Entries = {
	quantities: Record<QuantityConcept, number>;
	nonSalaryBonus: number;
	loans: number;
	other: number;
	loansDescription: string | null;
	otherDescription: string | null;
};

const RUN_COLUMNS = [
	'week_number',
	'period_end',
	'payment_date',
	'employee_snapshot',
	'prepared_by',
	'earnings',
	'deductions',
	'settings_snapshot',
	'total_earnings',
	'total_deductions',
	'net_pay'
] as const;
type RunRow = Record<(typeof RUN_COLUMNS)[number], string | number | null> & {
	id: number;
	status: 'DRAFT' | 'PAID';
};

const dateSchema = z.iso.date();
const idSchema = z.coerce.number().int().positive();

function toPeriod(periodStart: string): Period {
	return {
		periodStart,
		periodEnd: addDays(periodStart, DAYS_PER_PERIOD - 1),
		extraHours: getExtraHoursRange(periodStart)
	};
}

/** `week` is any date of the week; this week by default, and never a later one. */
function findPeriod(week: unknown): Period {
	const today = getTodaysDate();
	const date = dateSchema.catch(today).parse(week ?? today);
	return toPeriod(getWeekStart(date > today ? today : date));
}

// Employed at some point between the Saturday whose hours it pays and the period's end.
function worksDuring(employee: Employee, { extraHours, periodEnd }: Period): boolean {
	return employee.employment.some(
		(period) => period.start <= periodEnd && (null === period.end || extraHours.start <= period.end)
	);
}

async function findPunches(
	db: D1Database,
	employeeId: number,
	{ start, end }: Period['extraHours']
): Promise<DayPunches[]> {
	const { results } = await db
		.prepare(
			`select work_date as workDate, morning_in as morningIn, morning_out as morningOut,
			afternoon_in as afternoonIn, afternoon_out as afternoonOut
			from timesheets where employee_id = ? and work_date between ? and ?`
		)
		.bind(employeeId, start, end)
		.all<DayPunches>();
	return results;
}

/** The seven hours rows of the extra-hours range's punches, in hours. */
function deriveHours(days: DayPunches[], settings: PayrollSettings): Record<HourConcept, number> {
	const minutes = Object.fromEntries(HOUR_CONCEPTS.map((concept) => [concept, 0]));
	for (const day of days) {
		const isHoliday = settings.PAYROLL_HOLIDAYS.some((holiday) => day.workDate === holiday.date);
		const overtime = deriveOvertime(day, isHoliday, settings);
		for (const concept of HOUR_CONCEPTS) {
			minutes[concept] += overtime[DERIVED_ROWS[concept]];
		}
	}
	return Object.fromEntries(
		HOUR_CONCEPTS.map((concept) => [concept, minutes[concept] / MINUTES_PER_HOUR])
	) as Record<HourConcept, number>;
}

// What a calculation reads besides the entries.
type Context = {
	employee: Employee;
	derived: Record<HourConcept, number>;
	settings: PayrollSettings;
};

function calculate(entries: Entries, { employee, derived, settings }: Context): Computed {
	const settlement = calculateSettlement(
		{ monthlySalary: employee.monthlySalary, ...entries },
		settings
	);
	const descriptions: Partial<Record<DeductionConcept, string | null>> = {
		LOANS: entries.loansDescription,
		OTHER: entries.otherDescription
	};
	const earnings = earningsSchema.parse(
		settlement.earnings.map((line) =>
			line.concept in DERIVED_ROWS
				? { ...line, derived_qty: derived[line.concept as HourConcept] }
				: line
		)
	);
	const deductions = deductionsSchema.parse(
		settlement.deductions.map((line) => ({
			...line,
			description: descriptions[line.concept] ?? undefined
		}))
	);
	const { totalEarnings, totalDeductions, netPay } = settlement;
	return { earnings, deductions, totalEarnings, totalDeductions, netPay };
}

function readStored(row: RunRow): Computed {
	return {
		earnings: earningsSchema.parse(JSON.parse(String(row.earnings))),
		deductions: deductionsSchema.parse(JSON.parse(String(row.deductions))),
		totalEarnings: Number(row.total_earnings),
		totalDeductions: Number(row.total_deductions),
		netPay: Number(row.net_pay)
	};
}

// Recargo festivo took over the jornada a festivo's overtime used to pay: a draft saved without
// its rows recalculates those too, or a corrected figure would pay the jornada twice.
const REDERIVED_WITHOUT_RECARGO: readonly QuantityConcept[] = [
	'HOLIDAY_SURCHARGE',
	'HOLIDAY_NIGHT_SURCHARGE',
	'HOLIDAY_OVERTIME_DAY',
	'HOLIDAY_OVERTIME_NIGHT'
];

function isSavedBeforeRecargo(earnings: StoredEarning[]): boolean {
	return !earnings.some(({ concept }) => 'HOLIDAY_SURCHARGE' === concept);
}

// A corrected row keeps what the manager typed; an untouched one takes the hours log's value, as
// does a festivo's row in a draft saved before recargo festivo existed.
function readQuantity(
	concept: QuantityConcept,
	line: StoredEarning | undefined,
	{ derived, isBeforeRecargo }: { derived: Record<HourConcept, number>; isBeforeRecargo: boolean }
) {
	const isHours = concept in DERIVED_ROWS;
	const isUntouched = undefined === line || line.derived_qty === line.qty;
	const isRederived = isBeforeRecargo && REDERIVED_WITHOUT_RECARGO.includes(concept);
	if (isHours && (isUntouched || isRederived)) {
		return derived[concept as HourConcept];
	}
	return line?.qty ?? 0;
}

function readEntries(row: RunRow, derived: Record<HourConcept, number>): Entries {
	const { earnings, deductions } = readStored(row);
	const isBeforeRecargo = isSavedBeforeRecargo(earnings);
	const find = <Line extends { concept: string }>(lines: Line[], concept: string) =>
		lines.find((line) => concept === line.concept);
	const amountOf = (lines: { concept: string; amount: number }[], concept: string) =>
		find(lines, concept)?.amount ?? 0;
	const descriptionOf = (concept: DeductionConcept) =>
		find(deductions, concept)?.description ?? null;
	return {
		quantities: Object.fromEntries(
			QUANTITY_CONCEPTS.map((concept) => [
				concept,
				readQuantity(concept, find(earnings, concept), { derived, isBeforeRecargo })
			])
		) as Record<QuantityConcept, number>,
		nonSalaryBonus: amountOf(earnings, 'NON_SALARY_BONUS'),
		loans: amountOf(deductions, 'LOANS'),
		other: amountOf(deductions, 'OTHER'),
		loansDescription: descriptionOf('LOANS'),
		otherDescription: descriptionOf('OTHER')
	};
}

// The period's days inside an employment period: six unless hired or gone mid-week.
function countDaysEmployed(employee: Employee, { periodStart }: Period): number {
	const dates = Array.from({ length: DAYS_PER_PERIOD }, (_, index) => addDays(periodStart, index));
	return dates.filter((date) =>
		employee.employment.some(
			(each) => each.start <= date && (null === each.end || date <= each.end)
		)
	).length;
}

// A new draft's typed-in days: the days employed, Sunday's rest, and the allowance for those days.
function newEntries({ employee, derived }: Context, period: Period): Entries {
	const daysEmployed = countDaysEmployed(employee, period);
	const days = { DAYS_WORKED: daysEmployed, SUNDAY_REST: 1, TRANSPORT_ALLOWANCE: daysEmployed };
	return {
		quantities: { ...days, ...derived },
		nonSalaryBonus: 0,
		loans: 0,
		other: 0,
		loansDescription: null,
		otherDescription: null
	};
}

async function findRun(db: D1Database, employeeId: number, periodStart: string) {
	return db
		.prepare(
			`select id, status, ${RUN_COLUMNS.join(', ')} from payroll_runs where employee_id = ? and period_start = ?`
		)
		.bind(employeeId, periodStart)
		.first<RunRow>();
}

/** The company's own count: the latest earlier settlement's + 1, back to 1 in January. */
async function proposeWeekNumber(db: D1Database, { periodStart, periodEnd }: Period) {
	const previous = await db
		.prepare(
			'select week_number, period_end from payroll_runs where period_start < ? order by period_start desc, week_number desc limit 1'
		)
		.bind(periodStart)
		.first<{ week_number: number; period_end: string }>();
	const isSameYear = previous?.period_end.slice(0, 4) === periodEnd.slice(0, 4);
	return null !== previous && isSameYear
		? { weekNumber: previous.week_number + 1, previousWeekNumber: previous.week_number }
		: { weekNumber: 1, previousWeekNumber: null };
}

function findById(employees: Employee[], employeeId: unknown): Employee | undefined {
	const id = idSchema.safeParse(employeeId);
	return employees.find((candidate) => id.success && id.data === candidate.id);
}

// The employee asked for must have worked the period, or none is: showing someone else instead is
// how the wrong person gets paid. The one preferred, picked earlier, is only kept if they did.
function pickEmployee(employees: Employee[], input: EmployeeChoice): Employee | undefined {
	if (null === input.employeeId || undefined === input.employeeId) {
		return findById(employees, input.preferredEmployeeId) ?? employees[0];
	}
	return findById(employees, input.employeeId);
}

function toDraft(
	run: Computed,
	details: Omit<PrintedDraft, keyof Computed | 'parameters'>,
	settings: PayrollSettings
): PrintedDraft {
	return {
		...details,
		earnings: run.earnings.map((line) => ({
			concept: line.concept,
			qty: line.qty ?? null,
			derivedQty: line.derived_qty ?? null,
			amount: line.amount
		})),
		deductions: run.deductions.map((line) => ({
			concept: line.concept,
			amount: line.amount,
			description: line.description ?? null
		})),
		totalEarnings: run.totalEarnings,
		totalDeductions: run.totalDeductions,
		netPay: run.netPay,
		parameters: settings
	};
}

type EmployeeChoice = { employeeId: unknown; preferredEmployeeId?: unknown };

/**
 * The week's employees and one of them's settlement (`employeeId`; otherwise `preferredEmployeeId`
 * if they worked the period, or the first one): the saved draft recalculated, or a new one proposed
 * from the hours log. Null when `employeeId` didn't work the period. Opening writes nothing.
 */
export async function openWeek(
	db: D1Database,
	input: EmployeeChoice & { week: unknown },
	actor: Actor | null
): Promise<PayrollWeek | null> {
	requireRole(actor, POLICIES.payroll);
	const opened = await openPrintedWeek(db, input, actor);
	if (null === opened || null === opened.draft) {
		return null === opened ? null : { ...opened, draft: null };
	}
	const { runId } = opened.draft;
	// Notas are written on the run: none until its first save.
	const notes =
		null === runId ? [] : await readNotes(db, { subject: 'PAYROLL_RUN', id: runId }, actor);
	return { ...opened, draft: { ...opened.draft, notes } };
}

async function openPrintedWeek(
	db: D1Database,
	input: EmployeeChoice & { week: unknown },
	actor: Actor | null
): Promise<OpenedWeek<PrintedDraft> | null> {
	requireRole(actor, POLICIES.payroll);
	const period = findPeriod(input.week);
	const employees = (await listEmployees(db, actor)).filter((each) => worksDuring(each, period));
	const options = employees.map(({ id, fullName, position }) => ({ id, fullName, position }));
	if (0 === employees.length) {
		return { ...period, employees: options, draft: null };
	}
	const employee = pickEmployee(employees, input);
	if (undefined === employee) {
		return null;
	}
	return {
		...period,
		employees: options,
		draft: await buildDraft(db, { employee, period })
	};
}

export type Receipt = Period & {
	draft: PrintedDraft;
	payment: Payment;
	company: CompanySettings;
};

/** Why there's no receipt: the employee didn't work the period, or the settlement isn't paid. */
export type MissingReceipt = { missing: 'employee' | 'payment' };

/**
 * The printed receipt of one employee's settlement for one week (`week` is any date of it): only
 * once it's paid, since the worker signs it when the money is handed over.
 */
export async function getReceipt(
	db: D1Database,
	input: { employeeId: unknown; week: unknown },
	actor: Actor | null
): Promise<Receipt | MissingReceipt> {
	const [opened, company] = await Promise.all([
		openPrintedWeek(db, input, actor),
		readSettings(db, COMPANY_SETTINGS)
	]);
	if (null === opened) {
		return { missing: 'employee' };
	}
	const { draft, ...week } = opened;
	// openWeek falls back to another employee: the receipt is only ever the one asked for.
	const isAsked = String(draft?.employeeId) === String(input.employeeId);
	if (null === draft || null === draft.payment || !isAsked) {
		return { missing: 'payment' };
	}
	const { periodStart, periodEnd, extraHours } = week;
	return { periodStart, periodEnd, extraHours, draft, payment: draft.payment, company };
}

async function buildDraft(
	db: D1Database,
	{ employee, period }: { employee: Employee; period: Period }
): Promise<PrintedDraft> {
	const [settings, row, proposal, days] = await Promise.all([
		readSettings(db, PAYROLL_SETTINGS),
		findRun(db, employee.id, period.periodStart),
		proposeWeekNumber(db, period),
		findPunches(db, employee.id, period.extraHours)
	]);
	const context = { employee, settings, derived: deriveHours(days, settings) };
	const details = {
		employeeId: employee.id,
		previousWeekNumber: proposal.previousWeekNumber,
		monthlySalary: employee.monthlySalary,
		employeeBankAccount: employee.salaryBankAccount
	};
	if (null === row) {
		const run = calculate(newEntries(context, period), context);
		const proposed = { weekNumber: proposal.weekNumber, paymentDate: period.periodEnd };
		return toDraft(run, { ...details, ...proposed, ...UNSAVED }, settings);
	}
	// A paid settlement is frozen: it shows what was stored, never a recalculation.
	const run =
		'PAID' === row.status ? readStored(row) : calculate(readEntries(row, context.derived), context);
	const saved = { weekNumber: Number(row.week_number), paymentDate: String(row.payment_date) };
	const stored = await readRunState(db, row);
	return toDraft(run, { ...details, ...saved, ...stored }, settings);
}

type RunState = Pick<Draft, 'status' | 'isSaved' | 'payment' | 'runId'>;

const UNSAVED: RunState = {
	status: 'DRAFT',
	isSaved: false,
	payment: null,
	runId: null
};

// A saved run's state: its payment, once paid.
async function readRunState(db: D1Database, row: RunRow): Promise<RunState> {
	const payment = await findPayment(db, row);
	return { status: row.status, isSaved: true, payment, runId: row.id };
}

type MovementRow = {
	payment_method: PaymentMethod;
	amount: number;
	movement_date: string;
	attributes: string;
	created_by: string;
};

async function findPayment(db: D1Database, row: RunRow): Promise<Payment | null> {
	if ('PAID' !== row.status) {
		return null;
	}
	const movement = await db
		.prepare(
			`select payment_method, amount, movement_date, attributes, created_by from cash_movements
			where entity_type = 'PAYROLL_RUN' and entity_id = ? and concept = 'PAYROLL'`
		)
		.bind(row.id)
		.first<MovementRow>();
	if (null === movement) {
		throw new Error(`Paid settlement ${row.id} has no PAYROLL movement`);
	}
	const attributes = readMovementAttributes(movement.attributes);
	const employee = employeeSnapshotSchema.parse(JSON.parse(String(row.employee_snapshot)));
	return {
		method: movement.payment_method,
		amount: -movement.amount,
		movementDate: movement.movement_date,
		bankAccount: attributes.bank_account ?? null,
		otherMethod: attributes.other_method ?? null,
		recordedBy: movement.created_by,
		employeeName: employee.full_name,
		employeeIdNumber: employee.id_number,
		employeePosition: employee.position,
		preparedBy: String(row.prepared_by)
	};
}

// Who the settlement is for, as they were when it was saved: what the receipt prints. SQLite
// validates nothing: checked on write and on read.
const employeeSnapshotSchema = z.object({
	full_name: z.string(),
	id_number: z.string(),
	position: z.string(),
	hire_date: z.iso.date().nullable() // the current employment period's start
});

function toEmployeeSnapshot(employee: Employee, period: Period): string {
	const hirePeriod = employee.employment.findLast((each) => each.start <= period.periodEnd);
	const snapshot = {
		full_name: employee.fullName,
		id_number: employee.idNumber,
		position: employee.position,
		hire_date: hirePeriod?.start ?? null
	};
	return JSON.stringify(employeeSnapshotSchema.parse(snapshot));
}

const QUANTITY_MESSAGE = 'Escribe una cantidad de 0 en adelante';
const quantitySchema = z
	.string()
	.transform(parseQuantity)
	.pipe(z.number(QUANTITY_MESSAGE).nonnegative(QUANTITY_MESSAGE));
const pesosSchema = z.string().transform(parsePesos);
const descriptionSchema = z
	.string()
	.trim()
	.optional()
	.transform((value) => value || null);

const WEEK_MESSAGE = 'Escribe el número de la semana, de 1 a 53';
const draftShape = {
	employee_id: idSchema,
	period_start: dateSchema.refine((date) => getWeekStart(date) === date),
	week_number: z.coerce
		.number(WEEK_MESSAGE)
		.int(WEEK_MESSAGE)
		.min(1, WEEK_MESSAGE)
		.max(53, WEEK_MESSAGE),
	payment_date: z.iso.date('Escoge la fecha de pago'),
	...Object.fromEntries(QUANTITY_CONCEPTS.map((concept) => [concept, quantitySchema])),
	NON_SALARY_BONUS: pesosSchema,
	LOANS: pesosSchema,
	OTHER: pesosSchema,
	'LOANS.description': descriptionSchema,
	'OTHER.description': descriptionSchema
};
// The worker signs for every deduction: one they can't identify isn't saved.
const OTHER_DESCRIBED = {
	check: (form: { OTHER: number; 'OTHER.description': string | null }) =>
		0 === form.OTHER || null !== form['OTHER.description'],
	params: {
		path: ['OTHER.description'],
		message: 'Escribe la descripción. «Otros» no se guarda sin ella.'
	}
};
const saveSchema = z.object(draftShape).refine(OTHER_DESCRIBED.check, OTHER_DESCRIBED.params);
type SaveForm = z.infer<typeof saveSchema> & Record<QuantityConcept, number>;

// The draft as typed plus how it's paid: a transfer names the account, «Otro» says which method.
const paymentSchema = z
	.object({
		...draftShape,
		payment_method: z.enum(PAYMENT_METHODS, 'Escoge el medio de pago'),
		bank_account: descriptionSchema,
		payment_method_other: descriptionSchema
	})
	.refine(OTHER_DESCRIBED.check, OTHER_DESCRIBED.params)
	.refine((form) => 'TRANSFER' !== form.payment_method || null !== form.bank_account, {
		path: ['bank_account'],
		message: 'Escribe la cuenta a la que se transfiere'
	})
	.refine((form) => 'OTHER' !== form.payment_method || null !== form.payment_method_other, {
		path: ['payment_method_other'],
		message: 'Escribe cuál medio de pago se usó'
	});
type PaymentForm = z.infer<typeof paymentSchema> & SaveForm;

function readForm(form: SaveForm): Entries {
	// Typed hours land on the minute, like the derived ones.
	const quantity = (concept: QuantityConcept) =>
		concept in DERIVED_ROWS ? roundToMinute(form[concept]) : form[concept];
	return {
		quantities: Object.fromEntries(
			QUANTITY_CONCEPTS.map((concept) => [concept, quantity(concept)])
		) as Record<QuantityConcept, number>,
		nonSalaryBonus: form.NON_SALARY_BONUS,
		loans: form.LOANS,
		other: form.OTHER,
		loansDescription: form['LOANS.description'],
		otherDescription: form['OTHER.description']
	};
}

function toSnapshot(settings: PayrollSettings): string {
	const texts = Object.fromEntries(
		Object.entries(settings).map(([key, value]) => [
			key,
			'string' === typeof value ? value : JSON.stringify(value)
		])
	);
	snapshotSchema.parse(texts);
	return JSON.stringify(texts);
}

/**
 * Creates or updates the employee's draft for the week: recalculated from the form, the hours log
 * and the current settings, with the snapshots of this moment. A paid settlement is never written.
 */
export async function saveDraft(
	db: D1Database,
	input: unknown,
	actor: Actor | null
): Promise<SaveResult> {
	requireRole(actor, POLICIES.payroll);
	const parsed = saveSchema.safeParse(input);
	return parsed.success ? writeDraft(db, parsed.data as SaveForm, actor) : invalid(parsed.error);
}

/**
 * Saves the form as the draft and records its payment, in that order: what's paid is what's on
 * screen. One batch marks it PAID, frozen from then on, and writes its `PAYROLL` movement.
 */
export async function recordPayment(
	db: D1Database,
	input: unknown,
	actor: Actor | null
): Promise<SaveResult> {
	requireRole(actor, POLICIES.payroll);
	const parsed = paymentSchema.safeParse(input);
	if (!parsed.success) {
		return invalid(parsed.error);
	}
	const form = parsed.data as PaymentForm;
	const saved = await writeDraft(db, form, actor);
	if (!saved.ok) {
		return saved;
	}
	// ponytail: two payments racing past the DRAFT check both write a movement; one manager pays.
	const row = (await findRun(db, form.employee_id, form.period_start))!;
	await db.batch(payStatements(db, actor, { form, row }));
	return { ok: true };
}

// The three things recording a payment does, in one batch: PAID, frozen, and its movement.
function payStatements(
	db: D1Database,
	actor: Actor,
	{ form, row }: { form: PaymentForm; row: RunRow }
) {
	const paid = auditedUpdate(db, {
		table: 'payroll_runs',
		entityType: 'PAYROLL_RUN',
		actor,
		id: row.id,
		current: { status: row.status },
		changes: { status: 'PAID' },
		action: 'PAID'
	});
	return [...paid, ...movementStatements(db, actor, toMovement(form, row))];
}

// The outflow: the net pay leaves on the payment date, to the account a transfer names.
function toMovement(form: PaymentForm, row: RunRow): Movement {
	return {
		concept: 'PAYROLL',
		payment_method: form.payment_method,
		amount: -Number(row.net_pay),
		movement_date: String(row.payment_date),
		entity_type: 'PAYROLL_RUN',
		entity_id: row.id,
		attributes: toMovementAttributes(form)
	};
}

// Only the key the method uses: a transfer's account, or which method «Otro» was.
function toMovementAttributes(form: PaymentForm): Movement['attributes'] {
	const attributes = {
		bank_account: 'TRANSFER' === form.payment_method ? form.bank_account : null,
		other_method: 'OTHER' === form.payment_method ? form.payment_method_other : null
	};
	return Object.fromEntries(Object.entries(attributes).filter(([, value]) => null !== value));
}

async function writeDraft(db: D1Database, form: SaveForm, actor: Actor): Promise<SaveResult> {
	const target = await findTarget(db, form, actor);
	if ('string' === typeof target) {
		return messageRefusal(target);
	}
	const save = { ...target, form, actor, settings: await readSettings(db, PAYROLL_SETTINGS) };
	const values = toColumns(save, await settle(db, save));
	const statements = writeStatements(db, actor, { ...target, values });
	if (0 < statements.length) {
		await db.batch(statements);
	}
	return { ok: true };
}

function writeStatements(
	db: D1Database,
	actor: Actor,
	{ employee, period, row, values }: Target & { values: Row }
) {
	const write = { table: 'payroll_runs', entityType: 'PAYROLL_RUN', actor };
	if (null === row) {
		const key = { employee_id: employee.id, period_start: period.periodStart };
		return auditedInsert(db, { ...write, values: { ...key, ...values } });
	}
	return auditedUpdate(db, { ...write, id: row.id, current: row, changes: values });
}

type Target = { employee: Employee; period: Period; row: RunRow | null };
type Save = Target & { form: SaveForm; actor: Actor; settings: PayrollSettings };

async function settle(db: D1Database, { employee, period, form, settings }: Save) {
	const days = await findPunches(db, employee.id, period.extraHours);
	return calculate(readForm(form), { employee, settings, derived: deriveHours(days, settings) });
}

/** The draft a save writes to, or why it can't. */
async function findTarget(db: D1Database, form: SaveForm, actor: Actor): Promise<Target | string> {
	const period = toPeriod(form.period_start);
	if (period.periodStart > getTodaysDate()) {
		return 'Ese periodo todavía no ha empezado';
	}
	const employee = await getEmployee(db, form.employee_id, actor);
	if (null === employee || !worksDuring(employee, period)) {
		return 'Ese empleado no trabajó en este periodo';
	}
	const row = await findRun(db, employee.id, period.periodStart);
	if ('PAID' === row?.status) {
		return 'Esta liquidación ya se pagó: no se puede cambiar';
	}
	return { employee, period, row };
}

// Every column a save writes but the two that identify the row.
function toColumns({ employee, period, form, settings, actor }: Save, run: Computed): Row {
	return {
		week_number: form.week_number,
		period_end: period.periodEnd,
		payment_date: form.payment_date,
		employee_snapshot: toEmployeeSnapshot(employee, period),
		prepared_by: actor.username,
		earnings: JSON.stringify(run.earnings),
		deductions: JSON.stringify(run.deductions),
		settings_snapshot: toSnapshot(settings),
		total_earnings: run.totalEarnings,
		total_deductions: run.totalDeductions,
		net_pay: run.netPay
	};
}
