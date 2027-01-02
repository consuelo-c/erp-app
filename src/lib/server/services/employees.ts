import { z } from 'zod';
import { POLICIES } from '#lib/roles.ts';
import { refusedFor, requireRole, type Actor } from '../actor';
import { findDeactivateProblem } from '../login-rules';
import { auditedInsert, auditedUpdate } from '../audit';
import { invalid, messageRefusal, type Refusal, type SaveResult } from '../result';
import {
	containing,
	optional,
	pageOfList,
	searchTextSchema,
	sortFields,
	type Clause
} from '../query';
import { matchesEveryWord } from '#lib/format.ts';
import { getActiveSort } from '#lib/list-sort.ts';
import { matchesStatus } from '#lib/status-filter.ts';
import { firstNoteStatements, hasNotesSql, readNotes, type Note } from './notes';
import {
	contactFieldsSchema,
	contactWrite,
	DOCUMENT_REQUIRED,
	documentIdSchema,
	documentSearchClause,
	findContactRow,
	isAutoDocument,
	whatsappClause
} from './contacts';

const periodSchema = z
	.object({ start: z.iso.date(), end: z.iso.date().nullable() })
	.refine((period) => null === period.end || period.end >= period.start, {
		message: 'Un período no puede terminar antes de empezar'
	});

export const employmentSchema = z
	.array(periodSchema)
	.nonempty()
	.refine(
		(periods) =>
			periods.every((period, i) => {
				const next = periods[i + 1];
				return undefined === next || (null !== period.end && period.end < next.start);
			}),
		{
			message: 'Los períodos deben ir en orden, sin cruzarse, y solo el último puede seguir abierto'
		}
	);

export const employeeAttributesSchema = z.object({
	monthly_salary: z.number().int().nonnegative(),
	position: z.string(),
	salary_bank_account: z.string().min(1).optional(),
	employment: employmentSchema
});

type Attributes = z.infer<typeof employeeAttributesSchema>;
type Period = z.infer<typeof periodSchema>;

export type Employee = {
	id: number;
	contactId: number;
	phone: string | null;
	whatsapp: string | null;
	fullName: string;
	idNumber: string;
	monthlySalary: number;
	position: string;
	salaryBankAccount: string | null;
	employment: Period[];
	isEmployed: boolean;
};

type EmployeeRow = {
	id: number;
	contact_id: number;
	phone: string | null;
	whatsapp: string | null;
	full_name: string;
	document_id: string;
	attributes: string;
};

const EMPLOYEE_COLUMNS = `employees.id, employees.contact_id, contacts.phone, contacts.whatsapp,
	contacts.full_name, contacts.document_id, employees.attributes`;
const EMPLOYEES_JOINED = 'from employees join contacts on contacts.id = employees.contact_id';
const EMPLOYEE_SELECT = `select ${EMPLOYEE_COLUMNS} ${EMPLOYEES_JOINED}`;

const detailsSchema = contactFieldsSchema.extend({
	document_id: documentIdSchema.pipe(z.string(DOCUMENT_REQUIRED)),
	monthly_salary: z
		.string()
		.transform((value) => value.replace(/\D/g, ''))
		.pipe(z.string().min(1, 'Escribe el salario mensual'))
		.transform(Number),
	position: z.string().trim().min(1, 'Escribe el cargo'),
	salary_bank_account: z
		.string()
		.trim()
		.optional()
		.transform((value) => value || undefined)
});

const idSchema = z.coerce.number().int().positive();

const createSchema = detailsSchema.extend({
	start: z.iso.date('Escoge la fecha de ingreso'),
	contact_id: z
		.string()
		.optional()
		.transform((value) => (value ? Number(value) : undefined))
		.pipe(z.number().int().positive().optional()),
	note: z.string().optional()
});
const updateSchema = detailsSchema.extend({ id: idSchema });
const endSchema = z.object({ id: idSchema, end: z.iso.date('Escoge la fecha de retiro') });
const rehireSchema = z.object({ id: idSchema, start: z.iso.date('Escoge la fecha de ingreso') });

function attributesJson(attributes: Attributes): string {
	const { monthly_salary, position, salary_bank_account, employment } =
		employeeAttributesSchema.parse(attributes);
	return JSON.stringify({ monthly_salary, position, salary_bank_account, employment });
}

function toEmployee(row: EmployeeRow): Employee {
	const attributes = employeeAttributesSchema.parse(JSON.parse(row.attributes));
	return {
		id: row.id,
		contactId: row.contact_id,
		phone: row.phone,
		whatsapp: row.whatsapp,
		fullName: row.full_name,
		idNumber: row.document_id,
		monthlySalary: attributes.monthly_salary,
		position: attributes.position,
		salaryBankAccount: attributes.salary_bank_account ?? null,
		employment: attributes.employment,
		isEmployed: null === attributes.employment.at(-1)?.end
	};
}

async function findRow(db: D1Database, id: number): Promise<EmployeeRow | null> {
	return db.prepare(`${EMPLOYEE_SELECT} where employees.id = ?`).bind(id).first<EmployeeRow>();
}

export type ListedEmployee = Employee & { hasNotes: boolean };

export async function listEmployees(
	db: D1Database,
	actor: Actor | null
): Promise<ListedEmployee[]> {
	requireRole(actor, POLICIES.employees);
	const { results } = await db
		.prepare(
			`select ${EMPLOYEE_COLUMNS}, ${hasNotesSql('EMPLOYEE')} as has_notes
			${EMPLOYEES_JOINED}`
		)
		.all<EmployeeRow & { has_notes: number }>();
	return results
		.map((row) => ({ ...toEmployee(row), hasNotes: 1 === row.has_notes }))
		.sort(
			(first, second) =>
				Number(second.isEmployed) - Number(first.isEmployed) ||
				first.fullName.localeCompare(second.fullName, 'es')
		);
}

export const EMPLOYEE_STATUSES = ['activos', 'retirados', 'todos'] as const;

const rosterSchema = z.object({
	text: optional(searchTextSchema),
	status: z.enum(EMPLOYEE_STATUSES).catch('activos'),
	...sortFields(['name', 'position', 'status', 'start', 'end']),
	page: z.coerce.number().int().min(1).catch(1)
});

export type RosterFilters = z.output<typeof rosterSchema>;

export type RosterEmployee = ListedEmployee & { start: string; end: string | null };

export type Roster = {
	employees: RosterEmployee[];
	hasRecords: boolean;
	total: number;
	pageCount: number;
	filters: RosterFilters;
};

function matchesRosterText(employee: ListedEmployee, text: string | undefined): boolean {
	if (undefined === text) {
		return true;
	}
	const digits = text.replace(/\D/g, '');
	return (
		matchesEveryWord(employee.fullName, text) ||
		('' !== digits && employee.idNumber.replace(/\D/g, '').includes(digits))
	);
}

function rosterOrder(
	filters: RosterFilters
): (first: RosterEmployee, second: RosterEmployee) => number {
	const { column, direction } = getActiveSort(filters, 'name', 'asc');
	const sign = 'asc' === direction ? 1 : -1;
	const byName = (first: RosterEmployee, second: RosterEmployee) =>
		first.fullName.localeCompare(second.fullName, 'es');
	const text =
		(value: (employee: RosterEmployee) => string) =>
		(first: RosterEmployee, second: RosterEmployee) =>
			value(first).localeCompare(value(second), 'es');
	const by = {
		name: byName,
		position: text((employee) => employee.position),
		status: (first: RosterEmployee, second: RosterEmployee) =>
			Number(second.isEmployed) - Number(first.isEmployed),
		start: text((employee) => employee.start),
		// A person still employed has no end date: it sorts after every date.
		end: text((employee) => employee.end ?? '9999-12-31')
	}[column as 'name'];
	return (first, second) => sign * by(first, second) || byName(first, second);
}

export async function listRoster(
	db: D1Database,
	input: unknown,
	actor: Actor | null
): Promise<Roster> {
	requireRole(actor, POLICIES.employees);
	const filters = rosterSchema.parse(input ?? {});
	const everyone = await listEmployees(db, actor);
	const matching = everyone
		.map((employee) => {
			const latest = employee.employment.at(-1)!;
			return { ...employee, start: latest.start, end: latest.end };
		})
		.filter((employee) => matchesStatus(employee.isEmployed, filters.status))
		.filter((employee) => matchesRosterText(employee, filters.text))
		.toSorted(rosterOrder(filters));
	const { items, total, page, pageCount } = pageOfList(matching, filters.page);
	return {
		employees: items,
		hasRecords: 0 < everyone.length,
		total,
		pageCount,
		filters: { ...filters, page }
	};
}

export type EmployeeLogin = { id: number; username: string; isActive: boolean };

export type EmployeeDetail = Employee & {
	notes: Note[];
	login: EmployeeLogin | null;
	allows: { openLogin: string | null; deactivateLogin: string | null };
};

const NO_LOGIN = 'Este empleado no tiene login';

export async function findLogin(db: D1Database, employeeId: number): Promise<EmployeeLogin | null> {
	const row = await db
		.prepare('select id, username, active from users where employee_id = ?')
		.bind(employeeId)
		.first<{ id: number; username: string; active: number }>();
	return null === row ? null : { id: row.id, username: row.username, isActive: 1 === row.active };
}

export async function getEmployee(
	db: D1Database,
	id: number,
	actor: Actor | null
): Promise<EmployeeDetail | null> {
	requireRole(actor, POLICIES.employees);
	const [row, notes, login] = await Promise.all([
		findRow(db, id),
		readNotes(db, { subject: 'EMPLOYEE', id }, actor),
		findLogin(db, id)
	]);
	return null === row
		? null
		: {
				...toEmployee(row),
				notes,
				login,
				allows: {
					openLogin: refusedFor(actor, POLICIES.logins, null === login ? NO_LOGIN : null),
					deactivateLogin: refusedFor(
						actor,
						POLICIES.logins,
						null === login ? NO_LOGIN : findDeactivateProblem(login, actor)
					)
				}
			};
}

type CandidateRow = {
	id: number;
	full_name: string;
	phone: string | null;
	whatsapp: string | null;
	document_id: string;
	employee_id: number | null;
};

const CANDIDATE_SELECT = `select contacts.id, contacts.full_name, contacts.phone, contacts.whatsapp,
	contacts.document_id, employees.id as employee_id
	from contacts left join employees on employees.contact_id = contacts.id`;

async function findCandidate(db: D1Database, id: number): Promise<CandidateRow | null> {
	return db.prepare(`${CANDIDATE_SELECT} where contacts.id = ?`).bind(id).first<CandidateRow>();
}

export type ContactCandidate = {
	id: number;
	fullName: string;
	phone: string | null;
	whatsapp: string | null;
	documentId: string | null;
	isEmployee: boolean;
};

const CANDIDATES_SHOWN = 5;

function candidateClauses(search: string): Clause[] {
	const text = containing(search);
	const digits = search.replace(/\D/g, '');
	return [
		{ sql: "contacts.full_name like ? escape '\\'", params: [text] },
		{ sql: "json_extract(contacts.attributes, '$.email') like ? escape '\\'", params: [text] },
		...[documentSearchClause(search, 'contacts.document_id')].filter((clause) => null !== clause),
		...(3 > digits.length ? [] : [{ sql: 'contacts.phone like ?', params: [`%${digits}%`] }]),
		...(/\p{L}/u.test(search) ? [whatsappClause(search, 'contacts.whatsapp')] : [])
	];
}

export async function searchContactCandidates(
	db: D1Database,
	typed: unknown,
	actor: Actor | null
): Promise<ContactCandidate[]> {
	requireRole(actor, POLICIES.employees);
	const search = z.string().trim().catch('').parse(typed);
	if (3 > search.length) {
		return [];
	}
	const clauses = candidateClauses(search);
	const { results } = await db
		.prepare(
			`${CANDIDATE_SELECT} where ${clauses.map((clause) => `(${clause.sql})`).join(' or ')}
			order by contacts.full_name collate nocase, contacts.id limit ?`
		)
		.bind(...clauses.flatMap((clause) => clause.params), CANDIDATES_SHOWN)
		.all<CandidateRow>();
	return results.map((row) => ({
		id: row.id,
		fullName: row.full_name,
		phone: row.phone,
		whatsapp: row.whatsapp,
		documentId: isAutoDocument(row.document_id) ? null : row.document_id,
		isEmployee: null !== row.employee_id
	}));
}

function alreadyEmployed(fullName: string): Refusal {
	return messageRefusal(`${fullName} ya está en Personal`);
}

const CONTACT_NOT_FOUND = messageRefusal('Ese contacto no existe');

async function pickedContact(
	db: D1Database,
	contactId: number | undefined
): Promise<{ picked: CandidateRow | null; refusal: Refusal | null }> {
	if (undefined === contactId) {
		return { picked: null, refusal: null };
	}
	const picked = await findCandidate(db, contactId);
	if (null === picked) {
		return { picked, refusal: CONTACT_NOT_FOUND };
	}
	return {
		picked,
		refusal: null === picked.employee_id ? null : alreadyEmployed(picked.full_name)
	};
}

export async function createEmployee(
	db: D1Database,
	input: unknown,
	actor: Actor | null
): Promise<SaveResult<{ id: number }>> {
	requireRole(actor, POLICIES.employees);
	const parsed = createSchema.safeParse(input);
	if (!parsed.success) {
		return invalid(parsed.error);
	}
	const { contact_id, phone, whatsapp, full_name, document_id, start, note, ...details } =
		parsed.data;
	const { picked, refusal } = await pickedContact(db, contact_id);
	if (null !== refusal) {
		return refusal;
	}
	const current = null === picked ? null : await findContactRow(db, picked.id);
	const fields = { phone, whatsapp, full_name, document_id };
	const contact = await contactWrite(db, actor, { current, draft: { fields } });
	if (!contact.ok) {
		return contact;
	}
	const attributes = attributesJson({ ...details, employment: [{ start, end: null }] });
	const results = await db.batch([
		...contact.statements,
		...employeeInsert(db, actor, { documentId: document_id, attributes }),
		...firstNoteStatements(db, { subject: 'EMPLOYEE', text: note }, actor)
	]);
	return { ok: true, id: results[contact.statements.length].meta.last_row_id };
}

function employeeInsert(
	db: D1Database,
	actor: Actor,
	{ documentId, attributes }: { documentId: string; attributes: string }
) {
	return auditedInsert(db, {
		table: 'employees',
		entityType: 'EMPLOYEE',
		actor,
		values: { attributes },
		computed: {
			contact_id: { sql: 'select id from contacts where document_id = ?', params: [documentId] }
		}
	});
}

function attributesUpdate(
	db: D1Database,
	actor: Actor,
	{ row, attributes }: { row: EmployeeRow; attributes: Attributes }
) {
	return auditedUpdate(db, {
		table: 'employees',
		entityType: 'EMPLOYEE',
		actor,
		id: row.id,
		current: { attributes: row.attributes },
		changes: { attributes: attributesJson(attributes) }
	});
}

async function run(
	db: D1Database,
	statements: D1PreparedStatement[],
	id: number
): Promise<SaveResult<{ id: number }>> {
	if (0 < statements.length) {
		await db.batch(statements);
	}
	return { ok: true, id };
}

const NOT_FOUND = messageRefusal('Ese empleado no existe');

export async function updateEmployee(
	db: D1Database,
	input: unknown,
	actor: Actor | null
): Promise<SaveResult<{ id: number }>> {
	requireRole(actor, POLICIES.employees);
	const parsed = updateSchema.safeParse(input);
	if (!parsed.success) {
		return invalid(parsed.error);
	}
	const { id, phone, whatsapp, full_name, document_id, ...details } = parsed.data;
	const row = await findRow(db, id);
	if (null === row) {
		return NOT_FOUND;
	}
	const current = await findContactRow(db, row.contact_id);
	const fields = { phone, whatsapp, full_name, document_id };
	const contact = await contactWrite(db, actor, { current, draft: { fields } });
	if (!contact.ok) {
		return contact;
	}
	const { employment } = toEmployee(row);
	const attributes = { ...details, employment };
	return run(db, [...contact.statements, ...attributesUpdate(db, actor, { row, attributes })], id);
}

async function changeEmployment(
	db: D1Database,
	actor: Actor,
	{ id, change }: { id: number; change: (employee: Employee) => Period[] | string }
): Promise<SaveResult<{ id: number }>> {
	const row = await findRow(db, id);
	if (null === row) {
		return NOT_FOUND;
	}
	const employee = toEmployee(row);
	const employment = change(employee);
	if ('string' === typeof employment) {
		return messageRefusal(employment);
	}
	const attributes = { ...employeeAttributesSchema.parse(JSON.parse(row.attributes)), employment };
	return run(db, attributesUpdate(db, actor, { row, attributes }), id);
}

export async function endEmployment(
	db: D1Database,
	input: unknown,
	actor: Actor | null
): Promise<SaveResult<{ id: number }>> {
	requireRole(actor, POLICIES.employees);
	const parsed = endSchema.safeParse(input);
	if (!parsed.success) {
		return invalid(parsed.error);
	}
	const { id, end } = parsed.data;
	return changeEmployment(db, actor, {
		id,
		change: ({ isEmployed, employment }) => {
			const current = employment.at(-1)!;
			if (!isEmployed) {
				return 'Este empleado ya está retirado';
			}
			if (end < current.start) {
				return 'La fecha de retiro no puede ser anterior al ingreso';
			}
			return [...employment.slice(0, -1), { ...current, end }];
		}
	});
}

export async function rehire(
	db: D1Database,
	input: unknown,
	actor: Actor | null
): Promise<SaveResult<{ id: number }>> {
	requireRole(actor, POLICIES.employees);
	const parsed = rehireSchema.safeParse(input);
	if (!parsed.success) {
		return invalid(parsed.error);
	}
	const { id, start } = parsed.data;
	return changeEmployment(db, actor, {
		id,
		change: ({ isEmployed, employment }) => {
			if (isEmployed) {
				return 'Este empleado ya está trabajando';
			}
			if (start <= employment.at(-1)!.end!) {
				return 'La fecha de ingreso debe ser posterior al último retiro';
			}
			return [...employment, { start, end: null }];
		}
	});
}
