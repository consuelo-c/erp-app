import { z } from 'zod';
import { POLICIES, type Policy } from '#lib/roles.ts';
import { requireRole, type Actor } from '../actor';
import { auditedInsert, auditedUpdate, nowInSeconds } from '../audit';
import { IN_IDS_SQL } from '../query';
import { invalid, messageRefusal, type SaveResult } from '../result';

export const NOTE_SUBJECTS = {
	CONTACT: { table: 'contacts', policy: 'contacts', missing: 'Ese contacto no existe' },
	ORDER: { table: 'orders', policy: 'anyLogin', missing: 'Ese pedido no existe' },
	QUOTE: { table: 'quotes', policy: 'quotes', missing: 'Esa cotización no existe' },
	EMPLOYEE: { table: 'employees', policy: 'employees', missing: 'Ese empleado no existe' },
	PRODUCT: { table: 'products', policy: 'manageProducts', missing: 'Ese producto no existe' },
	PAYROLL_RUN: { table: 'payroll_runs', policy: 'payroll', missing: 'Esa nómina no existe' },
	CASH_MOVEMENT: {
		table: 'cash_movements',
		policy: 'readsCashBook',
		missing: 'Ese movimiento no existe'
	}
} as const satisfies Record<string, { table: string; policy: Policy; missing: string }>;

export type NoteSubject = keyof typeof NOTE_SUBJECTS;

const SUBJECT_NAMES = Object.keys(NOTE_SUBJECTS) as [NoteSubject, ...NoteSubject[]];

export type Note = {
	id: number;
	text: string;
	author: string;
	createdAt: number;
	editedAt: number | null;
	canChange: boolean;
};

const CHANGE_WINDOW_SECONDS = 72 * 60 * 60;
const NOT_AUTHOR = 'Solo quien escribió la nota puede cambiarla';
const TOO_LATE = 'Ya pasaron 72 horas: la nota no se puede cambiar';

const textSchema = z.string('Escribe la nota').trim().min(1, 'Escribe la nota');
const idSchema = z.coerce.number().int().positive();

const addSchema = z.object({ subject: z.enum(SUBJECT_NAMES), id: idSchema, text: textSchema });
const changeSchema = z.object({ noteId: idSchema, text: textSchema });

const attributesSchema = z.union([
	z.strictObject({ employee_id: z.number().int().positive(), employee_name: z.string() }),
	z.strictObject({})
]);

type NoteAttributes = z.infer<typeof attributesSchema>;

type NoteRow = {
	id: number;
	entity_type: NoteSubject;
	entity_id: number;
	body: string;
	attributes: string;
	created_at: number;
	created_by: string;
	updated_at: number;
};

type StoredNote = Omit<NoteRow, 'attributes'> & { attributes: NoteAttributes };

function parseNote(row: NoteRow): StoredNote {
	return { ...row, attributes: attributesSchema.parse(JSON.parse(row.attributes)) };
}

function isAuthor(note: StoredNote, actor: Actor): boolean {
	return 'employee_id' in note.attributes
		? actor.employeeId === note.attributes.employee_id
		: null === actor.employeeId && actor.username === note.created_by;
}

function changeRefusal(note: StoredNote, actor: Actor): string | null {
	if (!isAuthor(note, actor)) {
		return NOT_AUTHOR;
	}
	return nowInSeconds() - note.created_at > CHANGE_WINDOW_SECONDS ? TOO_LATE : null;
}

async function recordExists(db: D1Database, subject: NoteSubject, id: number): Promise<boolean> {
	const { table } = NOTE_SUBJECTS[subject];
	const row = await db.prepare(`select 1 from ${table} where id = ?`).bind(id).first();
	return null !== row;
}

export async function addNote(
	db: D1Database,
	input: unknown,
	actor: Actor | null
): Promise<SaveResult<{ id: number }>> {
	requireRole(actor, POLICIES.anyLogin);
	const parsed = addSchema.safeParse(input);
	if (!parsed.success) {
		return invalid(parsed.error);
	}
	const { subject, id, text } = parsed.data;
	requireRole(actor, POLICIES[NOTE_SUBJECTS[subject].policy]);
	if (!(await recordExists(db, subject, id))) {
		return messageRefusal(NOTE_SUBJECTS[subject].missing);
	}
	const [inserted] = await db.batch(noteStatements(db, { subject, id, text }, actor));
	return { ok: true, id: inserted.meta.last_row_id };
}

const NOTE_SELECT = `select id, entity_type, entity_id, body, attributes, created_at, created_by, updated_at
	from notes`;

export async function changeNote(
	db: D1Database,
	input: unknown,
	actor: Actor | null
): Promise<SaveResult> {
	requireRole(actor, POLICIES.anyLogin);
	const parsed = changeSchema.safeParse(input);
	if (!parsed.success) {
		return invalid(parsed.error);
	}
	const { noteId, text } = parsed.data;
	const row = await db.prepare(`${NOTE_SELECT} where id = ?`).bind(noteId).first<NoteRow>();
	if (null === row) {
		return messageRefusal('Esa nota no existe');
	}
	const note = parseNote(row);
	requireRole(actor, POLICIES[NOTE_SUBJECTS[note.entity_type].policy]);
	const refused = changeRefusal(note, actor);
	return null === refused ? saveChange(db, actor, { note, text }) : messageRefusal(refused);
}

async function saveChange(
	db: D1Database,
	actor: Actor,
	{ note, text }: { note: StoredNote; text: string }
): Promise<SaveResult> {
	const statements = auditedUpdate(db, {
		table: 'notes',
		entityType: 'NOTE',
		actor,
		id: note.id,
		current: { body: note.body },
		changes: { body: text }
	});
	if (0 < statements.length) {
		await db.batch(statements);
	}
	return { ok: true };
}

export async function readNotes(
	db: D1Database,
	{ subject, id }: { subject: NoteSubject; id: number },
	actor: Actor
): Promise<Note[]> {
	return (await readNotesOf(db, { subject, ids: [id] }, actor)).get(id) ?? [];
}

export async function readNotesOf(
	db: D1Database,
	{ subject, ids }: { subject: NoteSubject; ids: number[] },
	actor: Actor
): Promise<Map<number, Note[]>> {
	const { results } = await db
		.prepare(
			`${NOTE_SELECT} where entity_type = ? and entity_id ${IN_IDS_SQL}
			order by created_at desc, id desc`
		)
		.bind(subject, JSON.stringify(ids))
		.all<NoteRow>();
	const bySubject = Map.groupBy(results, (row) => row.entity_id);
	return new Map(
		[...bySubject].map(([id, rows]) => [id, rows.map((row) => toNote(parseNote(row), actor))])
	);
}

function toNote(note: StoredNote, actor: Actor): Note {
	return {
		id: note.id,
		text: note.body,
		author: 'employee_name' in note.attributes ? note.attributes.employee_name : note.created_by,
		createdAt: note.created_at,
		editedAt: note.updated_at === note.created_at ? null : note.updated_at,
		canChange: null === changeRefusal(note, actor)
	};
}

function authorAttributes(actor: Actor) {
	return {
		sql: `select coalesce((select json_object('employee_id', employees.id, 'employee_name', contacts.full_name)
			from employees join contacts on contacts.id = employees.contact_id where employees.id = ?), '{}')`,
		params: [actor.employeeId]
	};
}

export function noteStatements(
	db: D1Database,
	{ subject, id, text }: { subject: NoteSubject; id: number; text: string | null | undefined },
	actor: Actor
): D1PreparedStatement[] {
	const body = text?.trim() ?? '';
	if ('' === body) {
		return [];
	}
	return auditedInsert(db, {
		table: 'notes',
		entityType: 'NOTE',
		actor,
		values: { entity_type: subject, entity_id: id, body },
		computed: { attributes: authorAttributes(actor) }
	});
}

export function firstNoteStatements(
	db: D1Database,
	{ subject, text }: { subject: NoteSubject; text: string | null | undefined },
	actor: Actor
): D1PreparedStatement[] {
	const body = text?.trim() ?? '';
	if ('' === body) {
		return [];
	}
	const { table } = NOTE_SUBJECTS[subject];
	return auditedInsert(db, {
		table: 'notes',
		entityType: 'NOTE',
		actor,
		values: { entity_type: subject, body },
		computed: {
			attributes: authorAttributes(actor),
			entity_id: { sql: `select max(id) from ${table}`, params: [], isLogged: true }
		}
	});
}

export function hasNotesSql(subject: NoteSubject): string {
	const { table } = NOTE_SUBJECTS[subject];
	return `exists (select 1 from notes where notes.entity_type = '${subject}' and notes.entity_id = ${table}.id)`;
}
