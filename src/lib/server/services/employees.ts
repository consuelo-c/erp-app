// The people on payroll. A row per person: leaving closes the last employment period and rehiring
// appends a new one, so the history stays on the same row. Each is a contact: name, ID number, phone
// and WhatsApp username live there, so they read the same in Contactos.

import { z } from 'zod';
import { POLICIES } from '$lib/roles';
import { requireRole, type Actor } from '../actor';
import { auditedInsert, auditedUpdate } from '../audit';
import { invalid, messageRefusal, type Refusal, type SaveResult } from '../result';
import { containing } from '../query';
import { firstNoteStatements, hasNotesSql, readNotes, type Note } from './notes';
import {
	capitalizeName,
	documentIdSchema,
	documentNumberOf,
	documentTakenRefusal,
	isAutoDocument,
	phoneSchema,
	whatsappClause,
	whatsappSchema
} from './contacts';

const periodSchema = z
	.object({ start: z.iso.date(), end: z.iso.date().nullable() })
	.refine((period) => null === period.end || period.end >= period.start, {
		message: 'Un período no puede terminar antes de empezar'
	});

/** Sorted, non-overlapping periods; only the last may be open (`end: null`). */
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

// SQLite validates nothing: the JSON is checked on write and on read, salary included.
// `salary_bank_account` is where payroll goes, not the contact's `bank_account`, which Sales may fill in.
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
	/** Its contact's: the username warning leaves the employee's own out. */
	contactId: number;
	phone: string | null;
	/** The WhatsApp username, without its `@`. */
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

// Every read of an employee's name goes through its contact.
const EMPLOYEE_COLUMNS = `employees.id, employees.contact_id, contacts.phone, contacts.whatsapp,
	contacts.full_name, contacts.document_id, employees.attributes`;
const EMPLOYEES_JOINED = 'from employees join contacts on contacts.id = employees.contact_id';
const EMPLOYEE_SELECT = `select ${EMPLOYEE_COLUMNS} ${EMPLOYEES_JOINED}`;

const detailsSchema = z.object({
	phone: phoneSchema,
	whatsapp: whatsappSchema,
	full_name: z.string().trim().min(1, 'Escribe el nombre completo'),
	// Optional on a contact, required and real on an employee: payroll prints it.
	document_id: documentIdSchema.pipe(
		z
			.string('Escribe la cédula')
			.refine((documentId) => !isAutoDocument(documentId), 'Escribe la cédula real')
	),
	// Punctuation is how people type it ($1.423.500): only the digits count.
	monthly_salary: z
		.string()
		.transform((value) => value.replace(/\D/g, ''))
		.pipe(z.string().min(1, 'Escribe el salario mensual'))
		.transform(Number),
	position: z.string().trim().min(1, 'Escribe el cargo'),
	// Optional: left blank, the key isn't stored.
	salary_bank_account: z
		.string()
		.trim()
		.optional()
		.transform((value) => value || undefined)
});

const idSchema = z.coerce.number().int().positive();

const createSchema = detailsSchema.extend({
	start: z.iso.date('Escoge la fecha de ingreso'),
	// The contact picked from the search; blank creates a new one.
	contact_id: z
		.string()
		.optional()
		.transform((value) => (value ? Number(value) : undefined))
		.pipe(z.number().int().positive().optional()),
	// Becomes the employee's first nota, never part of its attributes.
	note: z.string().optional()
});
const updateSchema = detailsSchema.extend({ id: idSchema });
const endSchema = z.object({ id: idSchema, end: z.iso.date('Escoge la fecha de retiro') });
const rehireSchema = z.object({ id: idSchema, start: z.iso.date('Escoge la fecha de ingreso') });

// Always the same key order, so an edit that changes nothing produces the same text and logs nothing.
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

/** Personal's row: the employee and whether it has any nota, for its «Tiene notas» icon. */
export type ListedEmployee = Employee & { hasNotes: boolean };

/** Every employee, the currently employed first; a few dozen rows, filtered in JS. */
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

/** The employee as its screen reads it, with «Notas internas» newest first. */
export type EmployeeDetail = Employee & { notes: Note[] };

export async function getEmployee(
	db: D1Database,
	id: number,
	actor: Actor | null
): Promise<EmployeeDetail | null> {
	requireRole(actor, POLICIES.employees);
	const [row, notes] = await Promise.all([
		findRow(db, id),
		readNotes(db, { subject: 'EMPLOYEE', id }, actor)
	]);
	return null === row ? null : { ...toEmployee(row), notes };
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
	/** Null when it's the automatic one: an employee's has to be typed. */
	documentId: string | null;
	isEmployee: boolean;
};

/** The search box shows this many; a longer list means the search needs more letters. */
const CANDIDATES_SHOWN = 5;

type Clause = { sql: string; params: string[] };

// Name or email by what's typed, and the username when it has letters; the phone by its digits and
// the document by its number, any dígito de verificación left out, three or more of either, as in
// Contactos. Never an automatic document.
function candidateClauses(search: string): Clause[] {
	const text = containing(search);
	const digits = search.replace(/\D/g, '');
	const document = documentNumberOf(search.replace(/[\s.]/g, '').toUpperCase()).replace(/-/g, '');
	return [
		{ sql: "contacts.full_name like ? escape '\\'", params: [text] },
		{ sql: "json_extract(contacts.attributes, '$.email') like ? escape '\\'", params: [text] },
		...(3 > document.length
			? []
			: [
					{
						sql: "contacts.document_id like ? escape '\\' and contacts.document_id not like '@%'",
						params: [containing(document)]
					}
				]),
		...(3 > digits.length ? [] : [{ sql: 'contacts.phone like ?', params: [`%${digits}%`] }]),
		...(/\p{L}/u.test(search) ? [whatsappClause(search, 'contacts.whatsapp')] : [])
	];
}

/**
 * The contacts a new employee could be, searched by name, phone, email or ID number, for the form
 * to pick one and fill in its data; none until three characters are typed.
 */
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

// A contact is at most one employee: `contact_id` is UNIQUE.
function alreadyEmployed(fullName: string): Refusal {
	return messageRefusal(`${fullName} ya está en Personal`);
}

const CONTACT_NOT_FOUND = messageRefusal('Ese contacto no existe');

// The picked contact, if any, and whether it can be this employee's.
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

/**
 * Creates the employee with their first employment period open, on the contact picked from the
 * search, its phone, name and ID number updated, or on a new one, all in one batch.
 */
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
	const taken = refusal ?? (await documentTakenRefusal(db, document_id, picked?.id ?? 0));
	if (null !== taken) {
		return taken;
	}
	const attributes = attributesJson({ ...details, employment: [{ start, end: null }] });
	const contact = contactWrite(db, actor, {
		picked,
		contact: { phone, whatsapp, full_name, document_id }
	});
	const results = await db.batch([
		...contact,
		...employeeInsert(db, actor, { documentId: document_id, attributes }),
		...firstNoteStatements(db, { subject: 'EMPLOYEE', text: note }, actor)
	]);
	// The employee's insert comes right after its contact's statements.
	return { ok: true, id: results[contact.length].meta.last_row_id };
}

type ContactColumns = {
	phone: string | null;
	whatsapp: string | null;
	full_name: string;
	document_id: string;
};

const CONTACT = { table: 'contacts', entityType: 'CONTACT' };

// A new contact is inserted, its name capitalized as Contactos › Nuevo saves it; a picked one gets
// what was typed, as an edit does.
function contactWrite(
	db: D1Database,
	actor: Actor,
	{ picked, contact }: { picked: CandidateRow | null; contact: ContactColumns }
) {
	if (null === picked) {
		const values = { ...contact, full_name: capitalizeName(contact.full_name) };
		return auditedInsert(db, { ...CONTACT, actor, values });
	}
	return auditedUpdate(db, { ...CONTACT, actor, id: picked.id, current: picked, changes: contact });
}

// The contact's id from its UNIQUE document, not last_insert_rowid(): by now that's its event's.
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

// An edit that changes nothing writes nothing.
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

/**
 * Name, ID number, phone and WhatsApp username, saved on the employee's own contact (never relinked to another), and
 * salary, position and payroll account; the employment periods change only by ending or rehiring.
 */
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
	const refusal = await documentTakenRefusal(db, document_id, row.contact_id);
	if (null !== refusal) {
		return refusal;
	}
	const { employment } = toEmployee(row);
	const contact = auditedUpdate(db, {
		...CONTACT,
		actor,
		id: row.contact_id,
		current: row,
		changes: { phone, whatsapp, full_name, document_id }
	});
	const attributes = { ...details, employment };
	return run(db, [...contact, ...attributesUpdate(db, actor, { row, attributes })], id);
}

// Ending and rehiring only change the periods: `change` returns the new ones, or why it can't.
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

/** Ends the open period on `end`. The row stays: employees own hours and settlements. */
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

/** Appends a new open period to the same row: a rehire is never a second employee. */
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
