import { z } from 'zod';
import { addDays, getTodaysDate, getWeekStart } from '$lib/datetime';
import { SETTINGS } from '$lib/settings';
import { POLICIES } from '$lib/roles';
import { requireRole, type Actor } from '../actor';
import {
	foldedSql,
	optional,
	paginate,
	searchTextSchema,
	withThisWeek,
	type Clause
} from '../query';
import { documentSearchClause, searchClause } from './contacts';
import { auditedInsert, auditedUpdate, type Row } from '../audit';
import { fieldsRefusal, invalid, messageRefusal, type Refusal, type SaveResult } from '../result';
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
	checkCashEntry,
	linkedOutflowStatements,
	movementStatements,
	readMovementAttributes,
	PAYMENT_METHODS,
	type Movement,
	type PaymentMethod
} from './cash';
import { getEmployee, listEmployees, type Employee } from './employees';
import { firstNoteStatements, readNotes, type Note } from './notes';
import {
	COMPANY_SETTINGS,
	readSettings,
	type CompanySettings,
	type SettingValues
} from './settings';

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

const MINUTES_PER_HOUR = 60;
const DAYS_PER_PERIOD = 6;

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

type Computed = {
	earnings: z.infer<typeof earningsSchema>;
	deductions: z.infer<typeof deductionsSchema>;
	totalEarnings: number;
	totalDeductions: number;
	netPay: number;
};
type StoredEarning = Computed['earnings'][number];

const snapshotSchema = z.object(
	Object.fromEntries(PAYROLL_SETTINGS.map((key) => [key, SETTINGS[key].schema]))
);

export type EarningRow = {
	concept: EarningConcept;
	qty: number | null;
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
	previousWeekNumber: number | null;
	paymentDate: string;
	earnings: EarningRow[];
	deductions: DeductionRow[];
	totalEarnings: number;
	totalDeductions: number;
	netPay: number;
	monthlySalary: number;
	parameters: PayrollParameters;
	employeeBankAccount: string | null;
	payment: Payment | null;
	runId: number | null;
	notes: Note[];
};

export type Payment = {
	method: PaymentMethod;
	amount: number;
	movementDate: string;
	bankAccount: string | null;
	otherMethod: string | null;
	recordedBy: string;
	employeeName: string;
	employeeIdNumber: string;
	employeePosition: string | null;
	preparedBy: string;
	movementId: number;
	receiptNumber: number;
};

type Period = {
	periodStart: string;
	periodEnd: string;
	extraHours: { start: string; end: string };
};

type PrintedDraft = Omit<Draft, 'notes'>;

type OpenedWeek<Settlement> = Period & {
	employees: { id: number; fullName: string; position: string }[];
	draft: Settlement | null;
};

export type PayrollWeek = OpenedWeek<Draft>;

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

function findPeriod(week: unknown): Period {
	const today = getTodaysDate();
	const date = dateSchema.catch(today).parse(week ?? today);
	return toPeriod(getWeekStart(date > today ? today : date));
}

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

const REDERIVED_WITHOUT_RECARGO: readonly QuantityConcept[] = [
	'HOLIDAY_SURCHARGE',
	'HOLIDAY_NIGHT_SURCHARGE',
	'HOLIDAY_OVERTIME_DAY',
	'HOLIDAY_OVERTIME_NIGHT'
];

function isSavedBeforeRecargo(earnings: StoredEarning[]): boolean {
	return !earnings.some(({ concept }) => 'HOLIDAY_SURCHARGE' === concept);
}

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

function countDaysEmployed(employee: Employee, { periodStart }: Period): number {
	const dates = Array.from({ length: DAYS_PER_PERIOD }, (_, index) => addDays(periodStart, index));
	return dates.filter((date) =>
		employee.employment.some(
			(each) => each.start <= date && (null === each.end || date <= each.end)
		)
	).length;
}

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

export type MissingReceipt = { missing: 'employee' | 'payment' };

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

async function readRunState(db: D1Database, row: RunRow): Promise<RunState> {
	const payment = await findPayment(db, row);
	return { status: row.status, isSaved: true, payment, runId: row.id };
}

type MovementRow = {
	id: number;
	receipt_number: number;
	payment_method: PaymentMethod;
	amount: number;
	movement_date: string;
	attributes: string;
	created_by: string;
	entity_id: number;
};

function findLiveMovement(db: D1Database, runId: number) {
	return db
		.prepare(
			`select id, receipt_number, payment_method, amount, movement_date, attributes, created_by, entity_id from cash_movements
			where entity_type = 'PAYROLL_RUN' and entity_id = ? and concept = 'PAYROLL' and reverses_id is null
				and not exists (select 1 from cash_movements as reversal where reversal.reverses_id = cash_movements.id)`
		)
		.bind(runId)
		.first<MovementRow>();
}

async function findPayment(db: D1Database, row: RunRow): Promise<Payment | null> {
	if ('PAID' !== row.status) {
		return null;
	}
	const movement = await findLiveMovement(db, row.id);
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
		preparedBy: String(row.prepared_by),
		movementId: movement.id,
		receiptNumber: movement.receipt_number
	};
}

const employeeSnapshotSchema = z.object({
	full_name: z.string(),
	id_number: z.string(),
	position: z.string(),
	hire_date: z.iso.date().nullable()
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

const paymentSchema = z
	.object({
		...draftShape,
		payment_method: z.enum(PAYMENT_METHODS, 'Escoge el medio de pago'),
		bank_account: descriptionSchema,
		other_method: descriptionSchema
	})
	.refine(OTHER_DESCRIBED.check, OTHER_DESCRIBED.params);
type PaymentForm = z.infer<typeof paymentSchema> & SaveForm;

function readForm(form: SaveForm): Entries {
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

export async function saveDraft(
	db: D1Database,
	input: unknown,
	actor: Actor | null
): Promise<SaveResult> {
	requireRole(actor, POLICIES.payroll);
	const parsed = saveSchema.safeParse(input);
	return parsed.success ? writeDraft(db, parsed.data as SaveForm, actor) : invalid(parsed.error);
}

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
	const refused = checkCashEntry(actor, 'PAYROLL', entryOf(form));
	if (null !== refused) {
		return paymentRefusal(refused);
	}
	const saved = await writeDraft(db, form, actor);
	if (!saved.ok) {
		return saved;
	}
	const row = (await findRun(db, form.employee_id, form.period_start))!;
	const statements = payStatements(db, actor, { form, row });
	if (!Array.isArray(statements)) {
		return paymentRefusal(statements);
	}
	await db.batch(statements);
	return { ok: true };
}

function entryOf(form: PaymentForm) {
	return {
		payment_method: form.payment_method,
		other_method: form.other_method ?? undefined,
		bank_account: form.bank_account ?? undefined,
		movement_date: form.payment_date
	};
}

const STALE_RUN = 'La liquidación cambió; revísala y paga de nuevo';

const payRunSchema = z.object({
	liquidacion: idSchema,
	net_pay: z.coerce.number().int(),
	payment_method: z.enum(PAYMENT_METHODS, 'Escoge el medio de pago').optional(),
	bank_account: z.string().optional(),
	other_method: z.string().optional(),
	movement_date: z.string().optional(),
	notes: z.string().optional()
});

type RunPaymentForm = Omit<z.output<typeof payRunSchema>, 'liquidacion' | 'net_pay'>;

/**
 * Pays a saved borrador from the one payment form: refused when the run is no longer DRAFT or its Neto is not the
 * posted one, checked by Caja's cash-entry rules, and written (movement, nota, PAID status and the date on both) in
 * one batch. Returns the movement's id.
 */
export async function payRun(
	db: D1Database,
	input: unknown,
	actor: Actor | null
): Promise<SaveResult<{ id: number }>> {
	requireRole(actor, POLICIES.payroll);
	const parsed = payRunSchema.safeParse(input);
	if (!parsed.success) {
		return invalid(parsed.error);
	}
	const { liquidacion, net_pay: netPay, ...form } = parsed.data;
	const row = await db
		.prepare('select * from payroll_runs where id = ?')
		.bind(liquidacion)
		.first<RunRow>();
	if (null === row) {
		return messageRefusal('Esa liquidación no existe.');
	}
	if ('DRAFT' !== row.status || Number(row.net_pay) !== netPay) {
		return messageRefusal(STALE_RUN);
	}
	const statements = runPaymentStatements(db, actor, { row, form, netPay });
	if (!Array.isArray(statements)) {
		return statements;
	}
	const results = await db.batch(statements);
	return { ok: true, id: results[0].meta.last_row_id };
}

/** The movement (and its nota) first, so its id is the first result of the batch; then the run's PAID. */
function runPaymentStatements(
	db: D1Database,
	actor: Actor,
	{ row, form, netPay }: { row: RunRow; form: RunPaymentForm; netPay: number }
): Refusal | D1PreparedStatement[] {
	const movement = linkedOutflowStatements(db, actor, {
		form,
		concept: 'PAYROLL',
		entity: { type: 'PAYROLL_RUN', id: row.id },
		amount: netPay
	});
	if (!Array.isArray(movement)) {
		return movement;
	}
	const paid = auditedUpdate(db, {
		table: 'payroll_runs',
		entityType: 'PAYROLL_RUN',
		actor,
		id: row.id,
		current: { status: row.status, payment_date: row.payment_date },
		changes: { status: 'PAID', payment_date: form.movement_date! },
		action: 'PAID'
	});
	return [...movement, ...paid];
}

const annulSchema = z.object({
	liquidacion: idSchema,
	reason: z.string('Escribe el motivo').trim().min(1, 'Escribe el motivo de la anulación')
});

/**
 * «Anular pago»: the contrario of the run's live PAYROLL movement (same method, account, other-method text and
 * date, so the pair nets to zero that day), the reason as its first nota, and the run back in DRAFT with a
 * «Pago anulado» event naming the annulled movement; all in one batch. Returns the contrario's id.
 */
export async function annulPayment(
	db: D1Database,
	input: unknown,
	actor: Actor | null
): Promise<SaveResult<{ id: number }>> {
	requireRole(actor, POLICIES.payroll);
	const parsed = annulSchema.safeParse(input);
	if (!parsed.success) {
		return invalid(parsed.error);
	}
	const { liquidacion, reason } = parsed.data;
	const row = await db
		.prepare('select * from payroll_runs where id = ?')
		.bind(liquidacion)
		.first<RunRow>();
	if (null === row) {
		return messageRefusal('Esa liquidación no existe.');
	}
	const payment = 'PAID' === row.status ? await findLiveMovement(db, row.id) : null;
	if (null === payment) {
		return messageRefusal('Esta liquidación no tiene un pago para anular.');
	}
	const results = await db.batch(annulStatements(db, actor, { row, payment, reason }));
	return { ok: true, id: results[0].meta.last_row_id };
}

function contraryOf(payment: MovementRow): Movement {
	const { bank_account, other_method, holder_employee_id } = readMovementAttributes(
		payment.attributes
	);
	return {
		concept: 'PAYROLL',
		payment_method: payment.payment_method,
		amount: -payment.amount,
		movement_date: payment.movement_date,
		entity_type: 'PAYROLL_RUN',
		entity_id: Number(payment.entity_id),
		reverses_id: payment.id,
		attributes: { bank_account, other_method, holder_employee_id }
	};
}

function annulStatements(
	db: D1Database,
	actor: Actor,
	{ row, payment, reason }: { row: RunRow; payment: MovementRow; reason: string }
): D1PreparedStatement[] {
	const contrary = movementStatements(db, actor, contraryOf(payment));
	const note = firstNoteStatements(db, { subject: 'CASH_MOVEMENT', text: reason }, actor);
	const reopened = auditedUpdate(db, {
		table: 'payroll_runs',
		entityType: 'PAYROLL_RUN',
		actor,
		id: row.id,
		current: { status: row.status },
		changes: { status: 'DRAFT' },
		logged: { before: {}, after: { payment_movement: payment.id } },
		action: 'PAYMENT_ANNULLED',
		reason
	});
	return [...contrary, ...note, ...reopened];
}

export type RunTimelineEntry = {
	id: number;
	action: string;
	createdAt: number;
	actorUsername: string;
	reason: string | null;
	paymentId: number | null;
	reversalId: number | null;
};

type TimelineRow = Omit<RunTimelineEntry, 'paymentId' | 'reversalId'> & { after: string | null };

/** A run's events, oldest first; an annulment carries the ids of the payment and of its contrario. */
export async function getRunTimeline(
	db: D1Database,
	id: unknown,
	actor: Actor | null
): Promise<RunTimelineEntry[] | null> {
	requireRole(actor, POLICIES.payroll);
	const runId = idSchema.safeParse(id);
	if (!runId.success) {
		return null;
	}
	const { results } = await db
		.prepare(
			`select id, action, created_at as createdAt, actor_username as actorUsername, reason, after
			from events where entity_type = 'PAYROLL_RUN' and entity_id = ? order by id`
		)
		.bind(runId.data)
		.all<TimelineRow>();
	if (0 === results.length) {
		return null;
	}
	return Promise.all(results.map(({ after, ...event }) => withMovements(db, event, after)));
}

async function withMovements(
	db: D1Database,
	event: Omit<TimelineRow, 'after'>,
	after: string | null
): Promise<RunTimelineEntry> {
	const logged =
		null === after
			? null
			: z.looseObject({ payment_movement: z.number().optional() }).parse(JSON.parse(after));
	const paymentId = logged?.payment_movement ?? null;
	if ('PAYMENT_ANNULLED' !== event.action || null === paymentId) {
		return { ...event, paymentId: null, reversalId: null };
	}
	const reversal = await db
		.prepare('select id from cash_movements where reverses_id = ?')
		.bind(paymentId)
		.first<{ id: number }>();
	return { ...event, paymentId, reversalId: reversal?.id ?? null };
}

function paymentRefusal(refused: Refusal): Refusal {
	const { movement_date: date, ...errors } = refused.errors;
	return fieldsRefusal(undefined === date ? errors : { ...errors, payment_date: date });
}

function payStatements(
	db: D1Database,
	actor: Actor,
	{ form, row }: { form: PaymentForm; row: RunRow }
): Refusal | D1PreparedStatement[] {
	const movement = linkedOutflowStatements(db, actor, {
		form: entryOf(form),
		concept: 'PAYROLL',
		entity: { type: 'PAYROLL_RUN', id: row.id },
		amount: Number(row.net_pay)
	});
	if (!Array.isArray(movement)) {
		return movement;
	}
	const paid = auditedUpdate(db, {
		table: 'payroll_runs',
		entityType: 'PAYROLL_RUN',
		actor,
		id: row.id,
		current: { status: row.status },
		changes: { status: 'PAID' },
		action: 'PAID'
	});
	return [...paid, ...movement];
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

export const PAYROLL_RUNS_PAGE_SIZE = 20;

const runsFiltersSchema = z.object({
	from: optional(z.iso.date()),
	to: optional(z.iso.date()),
	text: optional(searchTextSchema),
	status: optional(z.enum(['DRAFT', 'PAID'])),
	page: z.coerce.number().int().min(1).catch(1)
});

export type PayrollRunsFilters = z.output<typeof runsFiltersSchema> & { from: string; to: string };

export type PayrollRunSummary = {
	id: number;
	weekNumber: number;
	year: number;
	paymentDate: string | null;
	employeeName: string;
	status: 'DRAFT' | 'PAID';
};

export type PayrollRunsPage = {
	filters: PayrollRunsFilters;
	runs: PayrollRunSummary[];
	total: number;
	pageCount: number;
};

type RunSummaryRow = {
	id: number;
	week_number: number;
	period_end: string;
	payment_date: string;
	status: 'DRAFT' | 'PAID';
	full_name: string;
};

function employeeTextClause(text: string): Clause | null {
	const clauses = [
		searchClause(text, {
			textSql: foldedSql('contacts.full_name'),
			phoneSql: 'contacts.phone',
			whatsappSql: 'contacts.whatsapp'
		}),
		documentSearchClause(text, 'contacts.document_id')
	].filter((clause) => null !== clause);
	return 0 === clauses.length
		? null
		: {
				sql: clauses.map((clause) => `(${clause.sql})`).join(' or '),
				params: clauses.flatMap((clause) => clause.params)
			};
}

function runsClauses({ from, to, text, status }: PayrollRunsFilters): Clause[] {
	const textClause = undefined === text ? null : employeeTextClause(text);
	return [
		{ sql: 'payroll_runs.payment_date between ? and ?', params: [from, to] },
		...(undefined === status ? [] : [{ sql: 'payroll_runs.status = ?', params: [status] }]),
		...(null === textClause ? [] : [textClause])
	];
}

function toRunSummary(row: RunSummaryRow): PayrollRunSummary {
	return {
		id: row.id,
		weekNumber: row.week_number,
		year: Number(row.period_end.slice(0, 4)),
		paymentDate: 'PAID' === row.status ? row.payment_date : null,
		employeeName: row.full_name,
		status: row.status
	};
}

const RUNS_FROM_SQL = `from payroll_runs
	join employees on employees.id = payroll_runs.employee_id
	join contacts on contacts.id = employees.contact_id`;

export async function listPayrollRuns(
	db: D1Database,
	input: unknown,
	actor: Actor | null
): Promise<PayrollRunsPage> {
	requireRole(actor, POLICIES.payroll);
	const filters = runsFiltersSchema.parse(withThisWeek(input)) as PayrollRunsFilters;
	const clauses = runsClauses(filters);
	const where = clauses.map((clause) => `(${clause.sql})`).join(' and ');
	const params = clauses.flatMap((clause) => clause.params);
	const counted = await db
		.prepare(`select count(*) as total ${RUNS_FROM_SQL} where ${where}`)
		.bind(...params)
		.first<{ total: number }>();
	const total = counted!.total;
	const { page, pageCount, offset } = paginate(total, filters.page, PAYROLL_RUNS_PAGE_SIZE);
	const { results } = await db
		.prepare(
			`select payroll_runs.id, payroll_runs.week_number, payroll_runs.period_end,
				payroll_runs.payment_date, payroll_runs.status, contacts.full_name
			${RUNS_FROM_SQL} where ${where}
			order by payroll_runs.payment_date desc, contacts.full_name collate nocase, payroll_runs.id
			limit ? offset ?`
		)
		.bind(...params, PAYROLL_RUNS_PAGE_SIZE, offset)
		.all<RunSummaryRow>();
	const runs = results.map(toRunSummary);
	return { filters: { ...filters, page }, runs, total, pageCount };
}

export type PayrollRun = {
	id: number;
	employeeId: number;
	periodStart: string;
	status: 'DRAFT' | 'PAID';
};

export async function getPayrollRun(
	db: D1Database,
	input: unknown,
	actor: Actor | null
): Promise<PayrollRun | null> {
	requireRole(actor, POLICIES.payroll);
	const id = idSchema.safeParse(input);
	if (!id.success) {
		return null;
	}
	const row = await db
		.prepare('select id, employee_id, period_start, status from payroll_runs where id = ?')
		.bind(id.data)
		.first<{
			id: number;
			employee_id: number;
			period_start: string;
			status: PayrollRun['status'];
		}>();
	return null === row
		? null
		: {
				id: row.id,
				employeeId: row.employee_id,
				periodStart: row.period_start,
				status: row.status
			};
}
