// Contactos: the company's clients, providers and employees in one table, one document each; a phone
// or a WhatsApp username may be shared, and either may be missing. Never deleted: orders and
// employees point to them.

import { z } from 'zod';
import {
	BANNED,
	EMPLOYEE_FILTER,
	contactLabelsSchema,
	labelKeysSchema,
	makeLabelKey,
	sortByName,
	TRANSPORTER,
	type ContactLabel
} from '$lib/contact-labels';
import { fold } from '$lib/format';
import { normalizePhone } from '$lib/phone';
import { INVALID_WHATSAPP, normalizeWhatsapp } from '$lib/whatsapp';
import { POLICIES } from '$lib/roles';
import { hasAnyRole, requireRole, type Actor } from '../actor';
import { auditedInsert, auditedUpdate } from '../audit';
import { invalid, messageRefusal, refusal, type Refusal, type SaveResult } from '../result';
import { containing, foldedSql, paginate } from '../query';
import { firstNoteStatements, hasNotesSql, readNotes, type Note } from './notes';
import { readSettings } from './settings';

const optionalText = z.string().min(1).optional();

// SQLite validates nothing: the JSON is checked on write and on read. A new key is a code change.
export const contactAttributesSchema = z.strictObject({
	email: optionalText,
	address_1: optionalText,
	address_2: optionalText,
	bank_account: optionalText
});

type Attributes = z.infer<typeof contactAttributesSchema>;

export type Contact = {
	id: number;
	phone: string | null;
	/** The WhatsApp username, without its `@`. */
	whatsapp: string | null;
	fullName: string;
	/** A real one, or the automatic one «Cliente nuevo» gives: `@` and 8 characters. */
	documentId: string;
	/** Still the automatic one: Contactos keeps it while blank, and Sales may type the real one. */
	hasAutoDocument: boolean;
	/** The keys of its etiquetas, from `CONTACTS_LABELS`. */
	labels: string[];
	email: string | null;
	address1: string | null;
	address2: string | null;
	bankAccount: string | null;
	/** An employee points to it: its ID number is then never automatic. */
	isEmployee: boolean;
};

/** The columns as typed: `document_id` is null only on a contact not saved yet. */
type Columns = {
	phone: string | null;
	whatsapp: string | null;
	full_name: string;
	document_id: string | null;
	labels: string;
	attributes: string;
};

type ContactRow = Columns & { id: number; document_id: string; is_employee: number };

export const INVALID_PHONE =
	'Número no válido. Un número de Colombia tiene 10 dígitos; uno de otro país empieza con +.';

function requiredText(message: string) {
	return z.string(message).trim().min(1, message);
}

// Optional: left blank, the key isn't stored.
const blankable = z
	.string()
	.trim()
	.optional()
	.transform((value) => value || undefined);

// A blank optional value is null; anything typed must pass its normalizer.
function normalizedOrNull(normalize: (typed: string) => string | null, message: string) {
	return z
		.string()
		.trim()
		.optional()
		.transform((typed, context) => {
			if (!typed) {
				return null;
			}
			const normalized = normalize(typed);
			if (null === normalized) {
				context.addIssue({ code: 'custom', message });
				return z.NEVER;
			}
			return normalized;
		});
}

/** The typed phone, stored normalized, or null; the employee form takes it the same way. */
export const phoneSchema = normalizedOrNull(normalizePhone, INVALID_PHONE);

/** The typed WhatsApp username, stored without its `@`, or null; the employee form's too. */
export const whatsappSchema = normalizedOrNull(normalizeWhatsapp, INVALID_WHATSAPP);

// DIAN's, from the rightmost digit: a NIT has at most 15, so a longer number carries no dígito.
const CHECK_DIGIT_WEIGHTS = [3, 7, 13, 17, 19, 23, 29, 37, 41, 43, 47, 53, 59, 67, 71];

/** A NIT's dígito de verificación, by DIAN's mod-11: `811022351` → `7`. */
export function checkDigitOf(number: string): string {
	const sum = [...number]
		.reverse()
		.reduce((total, digit, index) => total + Number(digit) * CHECK_DIGIT_WEIGHTS[index], 0);
	const remainder = sum % 11;
	return String(remainder < 2 ? remainder : 11 - remainder);
}

function canCarryCheckDigit(number: string): boolean {
	return /^\d{1,15}$/.test(number);
}

// Spaces and dots go anywhere; only a hyphen before a last single digit, after a number a NIT can
// be, means anything: a passport's (`AB123-4`) is just how it's typed.
function readTypedDocument(typed: string): { number: string; checkDigit: string | null } {
	const compact = typed.replace(/[\s.]/g, '').toUpperCase();
	const [, numberPart, checkDigit] = compact.match(/^(.*)-(\d)$/) ?? [];
	const number = numberPart?.replace(/-/g, '');
	return undefined !== number && canCarryCheckDigit(number)
		? { number, checkDigit }
		: { number: compact.replace(/-/g, ''), checkDigit: null };
}

/** The number of a typed document, its dígito de verificación left out: what a search matches. */
export function typedDocumentNumber(typed: string): string {
	return readTypedDocument(typed).number;
}

const CHECK_DIGIT_MISMATCH = 'Revisa el NIT: el dígito de verificación no coincide';

/**
 * Spaces, dots and hyphens are how it's typed: «1.036.452.118» and «1036452118» are one document.
 * One digit after a last hyphen, following only digits, is a NIT's dígito de verificación, checked
 * and stored after the number: «811.022.351 - 7» is `811022351-7`. Without a hyphen the app can't tell it from a
 * cédula's last digit, so it's all number.
 */
export const documentIdSchema = z
	.string()
	.optional()
	.transform((typed, context) => {
		const { number, checkDigit } = readTypedDocument(typed ?? '');
		if (null === checkDigit) {
			return number || null;
		}
		if (checkDigitOf(number) !== checkDigit) {
			context.addIssue({ code: 'custom', message: CHECK_DIGIT_MISMATCH });
			return z.NEVER;
		}
		return `${number}-${checkDigit}`;
	});

// The number that identifies a stored document: its dígito de verificación, if any, left out.
function identifyingNumberOf(documentId: string): string {
	return documentId.replace(/-\d$/, '');
}

// Its dígito follows from the number, so it can be stored only these two ways: matching both by
// equality keeps the lookup on the UNIQUE index.
function storedFormsOf(documentId: string): string[] {
	const number = identifyingNumberOf(documentId);
	return canCarryCheckDigit(number) ? [number, `${number}-${checkDigitOf(number)}`] : [number];
}

/** Marks a document the app made up because none was given; no real one starts with it. */
export const AUTO_DOCUMENT_PREFIX = '@';

export function isAutoDocument(documentId: string): boolean {
	return documentId.startsWith(AUTO_DOCUMENT_PREFIX);
}

// Crockford's base32: 32 symbols divide 256 evenly, and none reads as another (no I, L, O, U).
const AUTO_DOCUMENT_SYMBOLS = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

/** Most clients never give one, yet the document is the contact's key: `@` and 8 random symbols. */
export function generateDocumentId(): string {
	const bytes = crypto.getRandomValues(new Uint8Array(8));
	const symbols = Array.from(bytes, (byte) => AUTO_DOCUMENT_SYMBOLS[byte % 32]);
	return AUTO_DOCUMENT_PREFIX + symbols.join('');
}

// Spanish names' connecting words: «María de la Cruz», never «María De La Cruz».
const LOWERCASE_WORDS = new Set(['de', 'del', 'la', 'las', 'los', 'y']);

// Up to three letters typed in capitals are an acronym («ABC», «SAS»), kept as typed.
const MAX_ACRONYM_LENGTH = 3;

function isAcronym(word: string): boolean {
	return word.length <= MAX_ACRONYM_LENGTH && word === word.toLocaleUpperCase('es');
}

function capitalizeLowercase(word: string): string {
	const isMixedCase =
		word !== word.toLocaleLowerCase('es') && word !== word.toLocaleUpperCase('es');
	if (isMixedCase || word.includes('.') || isAcronym(word)) {
		return word;
	}
	const lowercase = word.toLocaleLowerCase('es');
	return lowercase.charAt(0).toLocaleUpperCase('es') + lowercase.slice(1);
}

/**
 * The name a new contact is saved with: each word typed in lowercase or in all capitals gets a
 * capital and the rest lowercase, as does each part after a hyphen or an apostrophe. A mixed-case
 * word («McDonald») and a dotted one («S.A.S.») are kept as typed; an edit never comes through
 * here, so a wrong guess is fixed by editing it.
 */
export function capitalizeName(name: string): string {
	let wordIndex = 0;
	return name.replace(/\S+/g, (word) => {
		const isConnectingWord = 0 < wordIndex && LOWERCASE_WORDS.has(word);
		wordIndex += 1;
		return isConnectingWord ? word : word.replace(/[^-'’]+/g, capitalizeLowercase);
	});
}

const DOCUMENT_REQUIRED = 'Escribe la cédula o NIT';

// Most clients never give one: a blank one is saved as automatic, as «Cliente nuevo» does.
const formSchema = z.object({
	phone: phoneSchema,
	whatsapp: whatsappSchema,
	full_name: requiredText('Escribe el nombre'),
	document_id: documentIdSchema,
	email: blankable.pipe(z.email('Revisa el correo: le falta la @ o el dominio').optional()),
	address_1: blankable,
	address_2: blankable,
	bank_account: blankable,
	labels: labelKeysSchema.default([])
});

// Only a new contact takes «Nota»: it becomes its first nota, never part of the contact's row.
const createSchema = formSchema.extend({ note: z.string().optional() });

const updateSchema = formSchema.extend({ id: z.coerce.number().int().positive() });

type Form = z.output<typeof formSchema>;

// Both in a fixed order, so an edit that changes nothing produces the same text and logs nothing.
// Keys, not names: a rename changes no contact.
function labelsJson(labels: string[]): string {
	return JSON.stringify(labels.toSorted());
}

function attributesJson(attributes: Attributes): string {
	const { email, address_1, address_2, bank_account } = contactAttributesSchema.parse(attributes);
	return JSON.stringify({ email, address_1, address_2, bank_account });
}

function toColumns(form: Form): Columns {
	const { phone, whatsapp, full_name, document_id, labels, ...attributes } = form;
	return {
		phone,
		whatsapp,
		full_name,
		document_id,
		labels: labelsJson(labels),
		attributes: attributesJson(attributes)
	};
}

function toContact(row: ContactRow): Contact {
	const attributes = contactAttributesSchema.parse(JSON.parse(row.attributes));
	return {
		id: row.id,
		phone: row.phone,
		whatsapp: row.whatsapp,
		fullName: row.full_name,
		documentId: row.document_id,
		hasAutoDocument: isAutoDocument(row.document_id),
		labels: labelKeysSchema.parse(JSON.parse(row.labels)),
		email: attributes.email ?? null,
		address1: attributes.address_1 ?? null,
		address2: attributes.address_2 ?? null,
		bankAccount: attributes.bank_account ?? null,
		isEmployee: 1 === row.is_employee
	};
}

const NEW_CONTACT: Columns = {
	phone: null,
	whatsapp: null,
	full_name: '',
	document_id: null,
	labels: '[]',
	attributes: '{}'
};

function bankAccountOf(columns: Columns): string | null {
	return contactAttributesSchema.parse(JSON.parse(columns.attributes)).bank_account ?? null;
}

function isOverwritten(current: string | null, next: string | null): boolean {
	return null !== current && current !== next;
}

// A dígito de verificación added to the same number fills the document in; it doesn't change it.
function isDocumentOverwritten(current: string | null, next: string | null): boolean {
	const isCheckDigitAdded = null !== next && current === identifyingNumberOf(next);
	return isOverwritten(current, next) && !isCheckDigitAdded;
}

// What Sales may write over: nothing yet, or the automatic one «Cliente nuevo» left.
function realDocumentOf(columns: Columns): string | null {
	const documentId = columns.document_id;
	return null === documentId || isAutoDocument(documentId) ? null : documentId;
}

// Redirected money: whoever pays copies the saved account without checking it, so changing one
// that's set is the manager's, and so are the etiquetas: a provider's is what lets the company pay
// it, and Vetado is the manager's call. The ID number goes with a refund and is the contact's key:
// Sales fills in an empty or automatic one, as it fills an empty account, and only the manager
// changes a real one.
function changesLockedField(current: Columns, next: Columns): boolean {
	return (
		current.labels !== next.labels ||
		isDocumentOverwritten(realDocumentOf(current), next.document_id) ||
		isOverwritten(bankAccountOf(current), bankAccountOf(next))
	);
}

const LOCKED_FIELD = messageRefusal('Solo Gerente o Administrador cambian ese dato');

// The screen shows these fields locked to Sales; a save that changes them anyway was forged.
function lockedFieldRefusal(actor: Actor, current: Columns, next: Columns): Refusal | null {
	const isChangeAllowed =
		hasAnyRole(actor, POLICIES.lockedContactFields) || !changesLockedField(current, next);
	return isChangeAllowed ? null : LOCKED_FIELD;
}

function documentRefusal(message: string): Refusal {
	return refusal('document_id', message);
}

/** Why a document can't be saved on contact `exceptId`: another contact has its number. */
export async function documentTakenRefusal(
	db: D1Database,
	documentId: string,
	exceptId: number
): Promise<Refusal | null> {
	// The UNIQUE column still guards a race; this turns the common case into a message, not a 500.
	const forms = storedFormsOf(documentId);
	const owner = await db
		.prepare(
			`select full_name from contacts where document_id in (${forms.map(() => '?').join(', ')}) and id != ?`
		)
		.bind(...forms, exceptId)
		.first<{ full_name: string }>();
	return null === owner ? null : documentRefusal(`Esa cédula o NIT ya es de ${owner.full_name}`);
}

// A typed `@` would pass for an automatic document, and the automatic one already saved isn't a
// real one: either way the real one is still to be typed.
const AUTO_DOCUMENT_TYPED = documentRefusal(
	`Escribe la cédula o NIT real: los que empiezan con ${AUTO_DOCUMENT_PREFIX} son automáticos`
);

/** Why the typed document can't be saved on contact `exceptId`, or null when it can. */
async function documentRefusalOf(
	db: D1Database,
	documentId: string | null,
	exceptId: number
): Promise<Refusal | null> {
	if (null === documentId) {
		return null;
	}
	if (isAutoDocument(documentId)) {
		return AUTO_DOCUMENT_TYPED;
	}
	return documentTakenRefusal(db, documentId, exceptId);
}

async function readContactLabels(db: D1Database): Promise<ContactLabel[]> {
	const { CONTACTS_LABELS } = await readSettings(db, ['CONTACTS_LABELS']);
	return CONTACTS_LABELS;
}

/** Every etiqueta, A–Z: the contact form's chips, and the names of a contact's keys. */
export async function listContactLabels(
	db: D1Database,
	actor: Actor | null
): Promise<ContactLabel[]> {
	requireRole(actor, POLICIES.contacts);
	return readContactLabels(db);
}

// A key the form posts must still be in the setting: one deleted meanwhile, or forged, isn't saved.
async function unknownLabelRefusal(db: D1Database, labels: string[]): Promise<Refusal | null> {
	if (0 === labels.length) {
		return null;
	}
	const known = new Set((await readContactLabels(db)).map(({ key }) => key));
	if (labels.every((key) => known.has(key))) {
		return null;
	}
	return refusal('labels', 'Esa etiqueta ya no existe');
}

async function findRow(db: D1Database, id: number): Promise<ContactRow | null> {
	return db
		.prepare(
			`select id, phone, whatsapp, full_name, document_id, labels, attributes,
			exists (select 1 from employees where contact_id = contacts.id) as is_employee
			from contacts where id = ?`
		)
		.bind(id)
		.first<ContactRow>();
}

/** The contact as its screen reads it, with «Notas internas» newest first. */
export type ContactDetail = Contact & { notes: Note[] };

export async function getContact(
	db: D1Database,
	id: number,
	actor: Actor | null
): Promise<ContactDetail | null> {
	requireRole(actor, POLICIES.contacts);
	const [row, notes] = await Promise.all([
		findRow(db, id),
		readNotes(db, { subject: 'CONTACT', id }, actor)
	]);
	return null === row ? null : { ...toContact(row), notes };
}

/** The account a contact keeps for transfers to it, read from its `attributes` column, or null. */
export function readBankAccount(attributes: string): string | null {
	return bankAccountOf({ ...NEW_CONTACT, attributes });
}

// A blank document is saved as automatic, as «Cliente nuevo» does.
function newContactColumns(form: Form): Columns {
	return toColumns({
		...form,
		full_name: capitalizeName(form.full_name),
		document_id: form.document_id ?? generateDocumentId()
	});
}

export async function createContact(
	db: D1Database,
	input: unknown,
	actor: Actor | null
): Promise<SaveResult<{ id: number }>> {
	requireRole(actor, POLICIES.contacts);
	const parsed = createSchema.safeParse(input);
	if (!parsed.success) {
		return invalid(parsed.error);
	}
	const { note, ...form } = parsed.data;
	const columns = newContactColumns(form);
	const refusal =
		lockedFieldRefusal(actor, NEW_CONTACT, columns) ??
		(await unknownLabelRefusal(db, parsed.data.labels)) ??
		(await documentRefusalOf(db, parsed.data.document_id, 0));
	if (null !== refusal) {
		return refusal;
	}
	const statements = auditedInsert(db, {
		table: 'contacts',
		entityType: 'CONTACT',
		actor,
		values: columns
	});
	const firstNote = firstNoteStatements(db, { subject: 'CONTACT', text: note }, actor);
	const [inserted] = await db.batch([...statements, ...firstNote]);
	return { ok: true, id: inserted.meta.last_row_id };
}

// `attributes` is logged key by key: an account change reads as `attributes.bank_account`.
async function applyEdit(
	db: D1Database,
	actor: Actor,
	{ row, columns }: { row: ContactRow; columns: Columns }
): Promise<SaveResult<{ id: number }>> {
	const statements = auditedUpdate(db, {
		table: 'contacts',
		entityType: 'CONTACT',
		actor,
		id: row.id,
		current: row,
		changes: columns,
		jsonColumns: ['attributes']
	});
	if (0 < statements.length) {
		await db.batch(statements);
	}
	return { ok: true, id: row.id };
}

const NOT_FOUND = messageRefusal('Ese contacto no existe');

// The real one goes with refunds and is the contact's key: it's never blanked.
const DOCUMENT_BLANKED = documentRefusal(DOCUMENT_REQUIRED);

/** The edited row: a blank document keeps the automatic one; null when it would blank a real one. */
function editedColumns(row: ContactRow, form: Form): Columns | null {
	const isBlankingReal = null === form.document_id && !isAutoDocument(row.document_id);
	return isBlankingReal
		? null
		: toColumns({ ...form, document_id: form.document_id ?? row.document_id });
}

/** The whole form: a locked field Sales can't change still arrives, with its current value. */
export async function updateContact(
	db: D1Database,
	input: unknown,
	actor: Actor | null
): Promise<SaveResult<{ id: number }>> {
	requireRole(actor, POLICIES.contacts);
	const parsed = updateSchema.safeParse(input);
	if (!parsed.success) {
		return invalid(parsed.error);
	}
	const { id, ...form } = parsed.data;
	const row = await findRow(db, id);
	if (null === row) {
		return NOT_FOUND;
	}
	const columns = editedColumns(row, form);
	if (null === columns) {
		return DOCUMENT_BLANKED;
	}
	const refusal =
		lockedFieldRefusal(actor, row, columns) ??
		(await unknownLabelRefusal(db, form.labels)) ??
		(await documentRefusalOf(db, form.document_id, id));
	return refusal ?? applyEdit(db, actor, { row, columns });
}

/** A contact a create form's warning links to, in a new tab. */
export type ContactMatch = { id: number; fullName: string };

/** How many matches a similar-contact warning lists. */
const MATCHES_LIMIT = 5;

const typedText = z.string().catch('');

async function matchesWhere(db: D1Database, sql: string, params: (string | number)[]) {
	const { results } = await db
		.prepare(
			`select id, full_name from contacts where ${sql}
			order by full_name collate nocase, id limit ${MATCHES_LIMIT}`
		)
		.bind(...params)
		.all<{ id: number; full_name: string }>();
	return results.map((row) => ({ id: row.id, fullName: row.full_name }));
}

/**
 * The other contact with this username, any case, for the forms to warn under the field; null
 * when none has it or it isn't a valid one. It never stops a save: a username is no key.
 */
export async function findWhatsappOwner(
	db: D1Database,
	input: { whatsapp: unknown; exceptId: unknown },
	actor: Actor | null
): Promise<ContactMatch | null> {
	requireRole(actor, POLICIES.contacts);
	const whatsapp = normalizeWhatsapp(typedText.parse(input.whatsapp));
	if (null === whatsapp) {
		return null;
	}
	const exceptId = z.coerce
		.number()
		.int()
		.catch(0)
		.parse(input.exceptId ?? 0);
	// Usernames are ASCII, so nocase folds them whole.
	const [owner] = await matchesWhere(db, 'whatsapp = ? collate nocase and id != ?', [
		whatsapp,
		exceptId
	]);
	return owner ?? null;
}

/**
 * The contacts whose name holds every word typed, accents and case ignored, for a create form to
 * warn that the client may exist: «Luz Restrepo» finds «Luz Marina Restrepo». Only words of 3+
 * letters count, and it takes 2 of them: «Luz» alone finds nothing. Never a refusal.
 */
export async function findContactsByName(
	db: D1Database,
	input: { fullName: unknown },
	actor: Actor | null
): Promise<ContactMatch[]> {
	requireRole(actor, POLICIES.contacts);
	const words = fold(typedText.parse(input.fullName))
		.split(/\s+/)
		.filter((word) => 3 <= word.length);
	if (2 > words.length) {
		return [];
	}
	const sql = words.map(() => `${foldedSql('full_name')} like ? escape '\\'`).join(' and ');
	return matchesWhere(db, sql, words.map(containing));
}

/** The contacts with this phone once normalized, for the same warning; none for an invalid one. */
export async function findContactsByPhone(
	db: D1Database,
	input: { phone: unknown },
	actor: Actor | null
): Promise<ContactMatch[]> {
	requireRole(actor, POLICIES.contacts);
	const phone = normalizePhone(typedText.parse(input.phone));
	return null === phone ? [] : matchesWhere(db, 'phone = ?', [phone]);
}

/** One page of the list; it never loads the whole table. */
export const CONTACTS_PAGE_SIZE = 20;

// Filters come from the URL: an empty or tampered value is ignored, not an error, and so is an
// etiqueta no longer in the setting. `page` past the last one shows the last, as in Pedidos.
const listSchema = z.object({
	search: z.string().trim().catch(''),
	label: z.string().optional().catch(undefined),
	page: z.coerce.number().int().min(1).catch(1)
});

export type ContactSummary = {
	id: number;
	fullName: string;
	phone: string | null;
	whatsapp: string | null;
	labels: string[];
	isEmployee: boolean;
	/** Whether it has any nota: the list's «Tiene notas» icon. */
	hasNotes: boolean;
};

export type ContactFilters = z.output<typeof listSchema>;

/** The filters come back parsed, `page` clamped: what the screen shows as chosen is what was applied. */
export type ContactPage = {
	contacts: ContactSummary[];
	total: number;
	pageCount: number;
	filters: ContactFilters;
	/** Every etiqueta, A–Z: the filter's options and the badges' names. */
	labels: ContactLabel[];
};

type Clause = { sql: string; params: string[] };

// The text typed, without a leading @, anywhere in the username, ignoring case as WhatsApp does:
// «luzma» and «@LUZMA» both find LuzMarinaR.
export function whatsappClause(search: string, whatsappSql = 'whatsapp'): Clause {
	return {
		sql: `lower(${whatsappSql}) like ? escape '\\'`,
		params: [containing(search.trim().replace(/^@/, '').toLowerCase())]
	};
}

// Letters search the text (the name, unless told otherwise): every word somewhere in it, in any
// order, accents and case folded; or the username. Otherwise the digits typed, three or more,
// anywhere in the phone, so «442 8890» finds 573104428890: not the normalizer, a fragment isn't a
// phone. A username always has a letter, so digits alone never search it.
export function searchClause(
	search: string,
	{ textSql = foldedSql('full_name'), phoneSql = 'phone', whatsappSql = 'whatsapp' } = {}
): Clause | null {
	if (/\p{L}/u.test(search)) {
		const words = fold(search).split(/\s+/).filter(Boolean);
		const username = whatsappClause(search, whatsappSql);
		return {
			sql: `(${words.map(() => `${textSql} like ? escape '\\'`).join(' and ')}) or ${username.sql}`,
			params: [...words.map(containing), ...username.params]
		};
	}
	const digits = search.replace(/\D/g, '');
	return 3 <= digits.length ? { sql: `${phoneSql} like ?`, params: [`%${digits}%`] } : null;
}

/**
 * A cédula or NIT by its number, three characters or more, its dígito de verificación typed or
 * not; never an automatic document, which nobody types.
 */
export function documentSearchClause(search: string, documentSql = 'document_id'): Clause | null {
	const number = typedDocumentNumber(search);
	return 3 > number.length
		? null
		: {
				sql: `${documentSql} like ? escape '\\' and ${documentSql} not like '${AUTO_DOCUMENT_PREFIX}%'`,
				params: [containing(number)]
			};
}

// The list's search: what `searchClause` finds, or the document.
function listSearchClause(search: string): Clause | null {
	const clauses = [searchClause(search), documentSearchClause(search)].filter(
		(clause) => null !== clause
	);
	return 0 === clauses.length
		? null
		: {
				sql: clauses.map((clause) => `(${clause.sql})`).join(' or '),
				params: clauses.flatMap((clause) => clause.params)
			};
}

// In SQL: this table holds every client, so it can reach thousands of rows.
function labelClause(label: string | undefined): Clause | null {
	if (undefined === label) {
		return null;
	}
	if (EMPLOYEE_FILTER === label) {
		return { sql: 'employees.id is not null', params: [] };
	}
	return {
		sql: 'exists (select 1 from json_each(contacts.labels) where value = ?)',
		params: [label]
	};
}

// The URL's filters, an etiqueta no longer in the setting dropped.
function parseFilters(input: unknown, labels: ContactLabel[]) {
	const parsed = listSchema.parse(input ?? {});
	const { label } = parsed;
	const isKnown = EMPLOYEE_FILTER === label || labels.some(({ key }) => key === label);
	return { ...parsed, label: isKnown ? label : undefined };
}

type SummaryRow = {
	id: number;
	full_name: string;
	phone: string | null;
	whatsapp: string | null;
	labels: string;
	is_employee: number;
	has_notes: number;
};

function toSummary(row: SummaryRow): ContactSummary {
	return {
		id: row.id,
		fullName: row.full_name,
		phone: row.phone,
		whatsapp: row.whatsapp,
		labels: labelKeysSchema.parse(JSON.parse(row.labels)),
		isEmployee: 1 === row.is_employee,
		hasNotes: 1 === row.has_notes
	};
}

function whereOf({ search, label }: ContactFilters): { where: string; params: string[] } {
	const clauses = [listSearchClause(search), labelClause(label)].filter(
		(clause) => null !== clause
	);
	return {
		where: clauses.map((clause) => `(${clause.sql})`).join(' and ') || '1',
		params: clauses.flatMap((clause) => clause.params)
	};
}

/**
 * One page of contacts sorted by name, narrowed by name, phone, username or cédula/NIT and by
 * etiqueta or employee.
 */
export async function listContacts(
	db: D1Database,
	input: unknown,
	actor: Actor | null
): Promise<ContactPage> {
	requireRole(actor, POLICIES.contacts);
	const labels = await readContactLabels(db);
	const parsed = parseFilters(input, labels);
	const { where, params } = whereOf(parsed);
	const from = 'from contacts left join employees on employees.contact_id = contacts.id';
	const count = await db
		.prepare(`select count(*) as total ${from} where ${where}`)
		.bind(...params)
		.first<{ total: number }>();
	const total = count?.total ?? 0;
	const { page, pageCount, offset } = paginate(total, parsed.page, CONTACTS_PAGE_SIZE);
	const filters = { ...parsed, page };
	// ponytail: nocase folds ASCII only, so «Ángela» sorts after Z; a sort key column if it bothers.
	const { results } = await db
		.prepare(
			`select contacts.id, full_name, phone, contacts.whatsapp, labels, employees.id is not null as is_employee,
			${hasNotesSql('CONTACT')} as has_notes
			${from} where ${where}
			order by full_name collate nocase, contacts.id limit ? offset ?`
		)
		.bind(...params, CONTACTS_PAGE_SIZE, offset)
		.all<SummaryRow>();
	return { contacts: results.map(toSummary), total, pageCount, filters, labels };
}

/**
 * A client added from the order form: the name, and the phone and username typed, each optional,
 * and an automatic document.
 */
export type NewClient = {
	phone: string | null;
	whatsapp: string | null;
	fullName: string;
	documentId: string;
};

/**
 * The contact's insert and its `CREATED` event, for the order's own `db.batch()`: the order then
 * finds its id by `document_id`, never by `last_insert_rowid()`.
 */
export function newClientStatements(
	db: D1Database,
	actor: Actor,
	client: NewClient
): D1PreparedStatement[] {
	return auditedInsert(db, {
		table: 'contacts',
		entityType: 'CONTACT',
		actor,
		values: {
			phone: client.phone,
			whatsapp: client.whatsapp,
			full_name: client.fullName,
			document_id: client.documentId,
			labels: '[]',
			attributes: '{}'
		}
	});
}

/** A contact the order form lists: its name and address pre-fill the order. */
export type ClientCandidate = {
	id: number;
	fullName: string;
	phone: string | null;
	whatsapp: string | null;
	address1: string | null;
	address2: string | null;
	/** Carries Vetado: the quote and order forms warn under «Cliente», and never block. */
	isBanned: boolean;
};

export function toClientCandidate(contact: Contact): ClientCandidate {
	const { id, fullName, phone, whatsapp, address1, address2, labels } = contact;
	return { id, fullName, phone, whatsapp, address1, address2, isBanned: labels.includes(BANNED) };
}

/** Whether contact `id` carries Vetado, for a quote or order the form opens with its saved client. */
export async function isBannedClient(
	db: D1Database,
	id: number,
	actor: Actor | null
): Promise<boolean> {
	const contact = await getContact(db, id, actor);
	return contact?.labels.includes(BANNED) ?? false;
}

// The name and both address lines, folded, so «diana poblado» finds Diana in El Poblado.
const CLIENT_TEXT_SQL = foldedSql(
	`full_name || ' ' || coalesce(json_extract(attributes, '$.address_1'), '') || ' ' ||
	coalesce(json_extract(attributes, '$.address_2'), '')`
);

/** The order form's client search lists at most this many. */
const CLIENT_MATCHES = 10;

/**
 * The first contacts by name whose name or address has every word typed, or whose username has
 * the text, or whose phone has the digits typed. None is picked for the salesperson: several may share a phone.
 */
export async function searchClients(
	db: D1Database,
	typed: unknown,
	actor: Actor | null
): Promise<ClientCandidate[]> {
	requireRole(actor, POLICIES.contacts);
	const clause = searchClause(z.string().trim().catch('').parse(typed), {
		textSql: CLIENT_TEXT_SQL
	});
	if (null === clause) {
		return [];
	}
	const { results } = await db
		.prepare(
			`select id, phone, whatsapp, full_name, document_id, labels, attributes, 0 as is_employee
			from contacts where (${clause.sql}) order by full_name collate nocase, id limit ?`
		)
		.bind(...clause.params, CLIENT_MATCHES)
		.all<ContactRow>();
	return results.map(toContact).map(toClientCandidate);
}

/** A carrier the order form offers: a contact carrying the etiqueta TRANSPORTER. */
export type Transporter = {
	id: number;
	fullName: string;
	phone: string | null;
	whatsapp: string | null;
};

/** Every transporter by name, filtered in SQL. Creating one is the manager's, in Contactos. */
export async function listTransporters(
	db: D1Database,
	actor: Actor | null
): Promise<Transporter[]> {
	requireRole(actor, POLICIES.contacts);
	const { results } = await db
		.prepare(
			`select id, full_name as fullName, phone, whatsapp from contacts
			where exists (select 1 from json_each(contacts.labels) where value = ?)
			order by full_name collate nocase, id`
		)
		.bind(TRANSPORTER)
		.all<Transporter>();
	return results;
}

const BUILT_IN_LABELS: readonly string[] = [TRANSPORTER, BANNED];

export type LabelRow = ContactLabel & { contactCount: number; isBuiltIn: boolean };

const nameSchema = z.object({ name: z.string().trim().min(1, 'Escribe el nombre') });
const keySchema = z.object({ key: z.string().min(1) });

const UNKNOWN_LABEL = messageRefusal('Esa etiqueta ya no existe');

/** Every etiqueta, A–Z, with how many contacts carry it. */
export async function listLabelRows(db: D1Database, actor: Actor | null): Promise<LabelRow[]> {
	requireRole(actor, POLICIES.contactLabels);
	const [labels, { results }] = await Promise.all([
		readContactLabels(db),
		db
			.prepare(
				'select value as key, count(*) as count from contacts, json_each(contacts.labels) group by value'
			)
			.all<{ key: string; count: number }>()
	]);
	const counts = new Map(results.map(({ key, count }) => [key, count]));
	return labels.map((label) => ({
		...label,
		contactCount: counts.get(label.key) ?? 0,
		isBuiltIn: BUILT_IN_LABELS.includes(label.key)
	}));
}

/** «Nueva etiqueta»: its key made from the name, never changed after. */
export async function createLabel(
	db: D1Database,
	input: unknown,
	actor: Actor | null
): Promise<SaveResult> {
	requireRole(actor, POLICIES.contactLabels);
	const parsed = nameSchema.safeParse(input);
	if (!parsed.success) {
		return messageRefusal(parsed.error.issues[0].message);
	}
	const current = await readContactLabels(db);
	const created = { key: makeLabelKey(parsed.data.name, current), name: parsed.data.name };
	return saveLabels(db, actor, {
		current,
		labels: [...current, created],
		changed: { before: [], after: [created] }
	});
}

/** A new name for an etiqueta; its key stays, so no contact changes. */
export async function renameLabel(
	db: D1Database,
	input: unknown,
	actor: Actor | null
): Promise<SaveResult> {
	requireRole(actor, POLICIES.contactLabels);
	const parsed = keySchema.extend(nameSchema.shape).safeParse(input);
	if (!parsed.success) {
		return messageRefusal(parsed.error.issues[0].message);
	}
	const { key, name } = parsed.data;
	const current = await readContactLabels(db);
	const old = current.find((label) => key === label.key);
	if (undefined === old) {
		return UNKNOWN_LABEL;
	}
	if (name === old.name) {
		return { ok: true };
	}
	const renamed = { key, name };
	return saveLabels(db, actor, {
		current,
		labels: current.map((label) => (key === label.key ? renamed : label)),
		changed: { before: [old], after: [renamed] }
	});
}

/** Removes an etiqueta and strips its key from every contact carrying it, in one batch. */
export async function deleteLabel(
	db: D1Database,
	input: unknown,
	actor: Actor | null
): Promise<SaveResult> {
	requireRole(actor, POLICIES.contactLabels);
	const { key } = keySchema.parse(input);
	if (BUILT_IN_LABELS.includes(key)) {
		return messageRefusal('Transportador y Vetado no se eliminan');
	}
	const current = await readContactLabels(db);
	const deleted = current.find((label) => key === label.key);
	if (undefined === deleted) {
		return UNKNOWN_LABEL;
	}
	return saveLabels(db, actor, {
		current,
		labels: current.filter((label) => key !== label.key),
		changed: { before: [deleted], after: [] },
		contactStatements: await stripLabelStatements(db, actor, key)
	});
}

async function stripLabelStatements(
	db: D1Database,
	actor: Actor,
	key: string
): Promise<D1PreparedStatement[]> {
	const { results } = await db
		.prepare(
			'select id, labels from contacts where exists (select 1 from json_each(contacts.labels) where value = ?)'
		)
		.bind(key)
		.all<{ id: number; labels: string }>();
	return results.flatMap(({ id, labels }) => {
		const kept = labelKeysSchema.parse(JSON.parse(labels)).filter((label) => key !== label);
		return auditedUpdate(db, {
			table: 'contacts',
			entityType: 'CONTACT',
			actor,
			id,
			current: { labels },
			changes: { labels: labelsJson(kept) }
		});
	});
}

type LabelsWrite = {
	current: ContactLabel[];
	labels: ContactLabel[];
	// Only the entries that changed go to the event, not the whole list.
	changed: { before: ContactLabel[]; after: ContactLabel[] };
	contactStatements?: D1PreparedStatement[];
};

// Sorted here, so the setting's schema has only a repeated name left to refuse.
async function saveLabels(db: D1Database, actor: Actor, write: LabelsWrite): Promise<SaveResult> {
	const parsed = contactLabelsSchema.safeParse(sortByName(write.labels));
	if (!parsed.success) {
		return messageRefusal(parsed.error.issues[0].message);
	}
	const settingStatements = auditedUpdate(db, {
		table: 'settings',
		entityType: 'SETTINGS',
		actor,
		idColumn: 'key',
		id: 'CONTACTS_LABELS',
		current: {},
		changes: {},
		unlogged: { value: JSON.stringify(parsed.data) },
		logged: {
			before: { value: JSON.stringify(write.changed.before) },
			after: { value: JSON.stringify(write.changed.after) }
		}
	});
	await db.batch([...settingStatements, ...(write.contactStatements ?? [])]);
	return { ok: true };
}
