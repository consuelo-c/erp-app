import { z } from 'zod';
import {
	BANNED,
	EMPLOYEE_FILTER,
	makeLabelKey,
	sortByName,
	TRANSPORTER,
	type ContactLabel
} from '#lib/contact-labels.ts';
import { contactLabelsSchema, labelKeysSchema } from '../contact-labels';
import { fold } from '#lib/format.ts';
import { normalizePhone } from '#lib/phone.ts';
import { INVALID_WHATSAPP, normalizeWhatsapp } from '#lib/whatsapp.ts';
import { POLICIES } from '#lib/roles.ts';
import { hasAnyRole, requireRole, type Actor } from '../actor';
import { auditedInsert, auditedUpdate } from '../audit';
import { invalid, messageRefusal, refusal, type Refusal, type SaveResult } from '../result';
import {
	containing,
	foldedSql,
	IN_IDS_SQL,
	PAGE_SIZE,
	paginate,
	sortFields,
	type Clause
} from '../query';
import { firstNoteStatements, hasNotesSql, readNotes, type Note } from './notes';
import { readSettings } from './settings';

const optionalText = z.string().min(1).optional();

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
	whatsapp: string | null;
	fullName: string;
	documentId: string;
	hasAutoDocument: boolean;
	labels: string[];
	email: string | null;
	address1: string | null;
	address2: string | null;
	bankAccount: string | null;
	isEmployee: boolean;
	isEmployed: boolean;
};

type Columns = {
	phone: string | null;
	whatsapp: string | null;
	full_name: string;
	document_id: string | null;
	labels: string;
	attributes: string;
};

export type ContactRow = Columns & {
	id: number;
	document_id: string;
	is_employee: number;
	is_employed: number;
};

export const INVALID_PHONE =
	'Número no válido. Un número de Colombia tiene 10 dígitos; uno de otro país empieza con +.';

function requiredText(message: string) {
	return z.string(message).trim().min(1, message);
}

const blankable = z
	.string()
	.trim()
	.optional()
	.transform((value) => value || undefined);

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

export const phoneSchema = normalizedOrNull(normalizePhone, INVALID_PHONE);

export const whatsappSchema = normalizedOrNull(normalizeWhatsapp, INVALID_WHATSAPP);

const CHECK_DIGIT_WEIGHTS = [3, 7, 13, 17, 19, 23, 29, 37, 41, 43, 47, 53, 59, 67, 71];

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

function readTypedDocument(typed: string): { number: string; checkDigit: string | null } {
	const compact = typed.replace(/[\s.]/g, '').toUpperCase();
	const [, numberPart, checkDigit] = compact.match(/^(.*)-(\d)$/) ?? [];
	const number = numberPart?.replace(/-/g, '');
	return undefined !== number && canCarryCheckDigit(number)
		? { number, checkDigit }
		: { number: compact.replace(/-/g, ''), checkDigit: null };
}

export function typedDocumentNumber(typed: string): string {
	return readTypedDocument(typed).number;
}

const CHECK_DIGIT_MISMATCH = 'Revisa el NIT: el dígito de verificación no coincide';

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

function identifyingNumberOf(documentId: string): string {
	return documentId.replace(/-\d$/, '');
}

function storedFormsOf(documentId: string): string[] {
	const number = identifyingNumberOf(documentId);
	return canCarryCheckDigit(number) ? [number, `${number}-${checkDigitOf(number)}`] : [number];
}

export const AUTO_DOCUMENT_PREFIX = '@';

export function isAutoDocument(documentId: string): boolean {
	return documentId.startsWith(AUTO_DOCUMENT_PREFIX);
}

const AUTO_DOCUMENT_SYMBOLS = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

export function generateDocumentId(): string {
	const bytes = crypto.getRandomValues(new Uint8Array(8));
	const symbols = Array.from(bytes, (byte) => AUTO_DOCUMENT_SYMBOLS[byte % 32]);
	return AUTO_DOCUMENT_PREFIX + symbols.join('');
}

const LOWERCASE_WORDS = new Set(['de', 'del', 'la', 'las', 'los', 'y']);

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

export function capitalizeName(name: string): string {
	let wordIndex = 0;
	return name.replace(/\S+/g, (word) => {
		const isConnectingWord = 0 < wordIndex && LOWERCASE_WORDS.has(word);
		wordIndex += 1;
		return isConnectingWord ? word : word.replace(/[^-'’]+/g, capitalizeLowercase);
	});
}

export const DOCUMENT_REQUIRED = 'Escribe la cédula o NIT';

export const contactFieldsSchema = z.object({
	phone: phoneSchema,
	whatsapp: whatsappSchema,
	full_name: requiredText('Escribe el nombre'),
	document_id: documentIdSchema
});

const formSchema = contactFieldsSchema.extend({
	email: blankable.pipe(z.email('Revisa el correo: le falta la @ o el dominio').optional()),
	address_1: blankable,
	address_2: blankable,
	bank_account: blankable,
	labels: labelKeysSchema.default([])
});

const createSchema = formSchema.extend({ note: z.string().optional() });

const updateSchema = formSchema.extend({ id: z.coerce.number().int().positive() });

type Form = z.output<typeof formSchema>;

function labelsJson(labels: string[]): string {
	return JSON.stringify(labels.toSorted());
}

function attributesJson(attributes: Attributes): string {
	const { email, address_1, address_2, bank_account } = contactAttributesSchema.parse(attributes);
	return JSON.stringify({ email, address_1, address_2, bank_account });
}

function toColumns(form: ContactFields & ContactDetails): Columns {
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
		isEmployee: 1 === row.is_employee,
		isEmployed: 1 === row.is_employed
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

function isDocumentOverwritten(current: string | null, next: string | null): boolean {
	const isCheckDigitAdded = null !== next && current === identifyingNumberOf(next);
	return isOverwritten(current, next) && !isCheckDigitAdded;
}

function realDocumentOf(columns: Columns): string | null {
	const documentId = columns.document_id;
	return null === documentId || isAutoDocument(documentId) ? null : documentId;
}

function changesLockedField(current: Columns, next: Columns): boolean {
	return (
		current.labels !== next.labels ||
		isDocumentOverwritten(realDocumentOf(current), next.document_id) ||
		isOverwritten(bankAccountOf(current), bankAccountOf(next))
	);
}

const LOCKED_FIELD = messageRefusal('Solo Gerente o Administrador cambian ese dato');

function changesEmploymentField(current: Columns, next: Columns): boolean {
	return (
		current.full_name !== next.full_name ||
		current.phone !== next.phone ||
		current.whatsapp !== next.whatsapp
	);
}

async function isEmployed(db: D1Database, contactId: number): Promise<boolean> {
	const row = await db
		.prepare(
			`select 1 as employed from employees where contact_id = ?
			and json_extract(attributes, '$.employment[#-1].end') is null`
		)
		.bind(contactId)
		.first();
	return null !== row;
}

async function lockedFieldRefusal(
	db: D1Database,
	actor: Actor,
	{ current, next }: { current: ContactRow | null; next: Columns }
): Promise<Refusal | null> {
	if (hasAnyRole(actor, POLICIES.lockedContactFields)) {
		return null;
	}
	const before = current ?? NEW_CONTACT;
	if (changesLockedField(before, next)) {
		return LOCKED_FIELD;
	}
	const isLockedByEmployment =
		null !== current && changesEmploymentField(current, next) && (await isEmployed(db, current.id));
	return isLockedByEmployment ? LOCKED_FIELD : null;
}

function documentRefusal(message: string): Refusal {
	return refusal('document_id', message);
}

export async function documentTakenRefusal(
	db: D1Database,
	documentId: string,
	exceptId: number
): Promise<Refusal | null> {
	const forms = storedFormsOf(documentId);
	const owner = await db
		.prepare(
			`select full_name from contacts where document_id in (${forms.map(() => '?').join(', ')}) and id != ?`
		)
		.bind(...forms, exceptId)
		.first<{ full_name: string }>();
	return null === owner ? null : documentRefusal(`Esa cédula o NIT ya es de ${owner.full_name}`);
}

const AUTO_DOCUMENT_TYPED = documentRefusal(
	`Escribe la cédula o NIT real: los que empiezan con ${AUTO_DOCUMENT_PREFIX} son automáticos`
);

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

export async function listContactLabels(
	db: D1Database,
	actor: Actor | null
): Promise<ContactLabel[]> {
	requireRole(actor, POLICIES.contacts);
	return readContactLabels(db);
}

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

export async function findContactRow(db: D1Database, id: number): Promise<ContactRow | null> {
	return db
		.prepare(
			`select id, phone, whatsapp, full_name, document_id, labels, attributes,
			exists (select 1 from employees where contact_id = contacts.id) as is_employee,
			exists (select 1 from employees where contact_id = contacts.id
				and json_extract(attributes, '$.employment[#-1].end') is null) as is_employed
			from contacts where id = ?`
		)
		.bind(id)
		.first<ContactRow>();
}

export type ContactDetail = Contact & { notes: Note[] };

export async function getContact(
	db: D1Database,
	id: number,
	actor: Actor | null
): Promise<ContactDetail | null> {
	requireRole(actor, POLICIES.contacts);
	const [row, notes] = await Promise.all([
		findContactRow(db, id),
		readNotes(db, { subject: 'CONTACT', id }, actor)
	]);
	return null === row ? null : { ...toContact(row), notes };
}

export function readBankAccount(attributes: string): string | null {
	return bankAccountOf({ ...NEW_CONTACT, attributes });
}

export type ContactFields = Pick<Form, 'phone' | 'whatsapp' | 'full_name' | 'document_id'>;
export type ContactDetails = Attributes & { labels: string[] };

type ContactDraft = { fields: ContactFields; details?: ContactDetails };

function detailsOf(row: ContactRow): ContactDetails {
	const attributes = contactAttributesSchema.parse(JSON.parse(row.attributes));
	return { ...attributes, labels: labelKeysSchema.parse(JSON.parse(row.labels)) };
}

function draftColumns(row: ContactRow | null, { fields, details }: ContactDraft): Columns | null {
	if (null === row) {
		return toColumns({
			...fields,
			...(details ?? { labels: [] }),
			full_name: capitalizeName(fields.full_name),
			document_id: fields.document_id ?? generateDocumentId()
		});
	}
	const isBlankingReal = null === fields.document_id && !isAutoDocument(row.document_id);
	return isBlankingReal
		? null
		: toColumns({
				...fields,
				...(details ?? detailsOf(row)),
				document_id: fields.document_id ?? row.document_id
			});
}

const DOCUMENT_BLANKED = documentRefusal(DOCUMENT_REQUIRED);

async function writeRefusal(
	db: D1Database,
	actor: Actor,
	{ current, columns, draft }: { current: ContactRow | null; columns: Columns; draft: ContactDraft }
): Promise<Refusal | null> {
	return (
		(await lockedFieldRefusal(db, actor, { current, next: columns })) ??
		(await unknownLabelRefusal(db, draft.details?.labels ?? [])) ??
		(await documentRefusalOf(db, draft.fields.document_id, current?.id ?? 0))
	);
}

export type ContactWrite = { ok: true; statements: D1PreparedStatement[] } | Refusal;

export async function contactWrite(
	db: D1Database,
	actor: Actor,
	{ current, draft }: { current: ContactRow | null; draft: ContactDraft }
): Promise<ContactWrite> {
	const columns = draftColumns(current, draft);
	if (null === columns) {
		return DOCUMENT_BLANKED;
	}
	const refusal = await writeRefusal(db, actor, { current, columns, draft });
	if (null !== refusal) {
		return refusal;
	}
	return { ok: true, statements: contactStatements(db, actor, { current, columns }) };
}

function contactStatements(
	db: D1Database,
	actor: Actor,
	{ current, columns }: { current: ContactRow | null; columns: Columns }
): D1PreparedStatement[] {
	const write = { table: 'contacts', entityType: 'CONTACT', actor };
	return null === current
		? auditedInsert(db, { ...write, values: columns })
		: auditedUpdate(db, {
				...write,
				id: current.id,
				current,
				changes: columns,
				jsonColumns: ['attributes']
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
	const { note, phone, whatsapp, full_name, document_id, ...details } = parsed.data;
	const fields = { phone, whatsapp, full_name, document_id };
	const write = await contactWrite(db, actor, { current: null, draft: { fields, details } });
	if (!write.ok) {
		return write;
	}
	const firstNote = firstNoteStatements(db, { subject: 'CONTACT', text: note }, actor);
	const [inserted] = await db.batch([...write.statements, ...firstNote]);
	return { ok: true, id: inserted.meta.last_row_id };
}

const NOT_FOUND = messageRefusal('Ese contacto no existe');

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
	const { id, phone, whatsapp, full_name, document_id, ...details } = parsed.data;
	const row = await findContactRow(db, id);
	if (null === row) {
		return NOT_FOUND;
	}
	const fields = { phone, whatsapp, full_name, document_id };
	const write = await contactWrite(db, actor, { current: row, draft: { fields, details } });
	if (!write.ok) {
		return write;
	}
	if (0 < write.statements.length) {
		await db.batch(write.statements);
	}
	return { ok: true, id };
}

export type ContactMatch = { id: number; fullName: string };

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
	const [owner] = await matchesWhere(db, 'whatsapp = ? collate nocase and id != ?', [
		whatsapp,
		exceptId
	]);
	return owner ?? null;
}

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

export async function findContactsByPhone(
	db: D1Database,
	input: { phone: unknown },
	actor: Actor | null
): Promise<ContactMatch[]> {
	requireRole(actor, POLICIES.contacts);
	const phone = normalizePhone(typedText.parse(input.phone));
	return null === phone ? [] : matchesWhere(db, 'phone = ?', [phone]);
}

const listSchema = z.object({
	search: z.string().trim().catch(''),
	label: z.string().optional().catch(undefined),
	...sortFields(['name', 'phone']),
	page: z.coerce.number().int().min(1).catch(1)
});

export type ContactSummary = {
	id: number;
	fullName: string;
	phone: string | null;
	whatsapp: string | null;
	labels: string[];
	isEmployee: boolean;
	hasNotes: boolean;
};

export type ContactFilters = z.output<typeof listSchema>;

export type ContactPage = {
	contacts: ContactSummary[];
	hasRecords: boolean;
	total: number;
	pageCount: number;
	filters: ContactFilters;
	labels: ContactLabel[];
};

export function whatsappClause(search: string, whatsappSql = 'whatsapp'): Clause {
	return {
		sql: `lower(${whatsappSql}) like ? escape '\\'`,
		params: [containing(search.trim().replace(/^@/, '').toLowerCase())]
	};
}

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

export function documentSearchClause(search: string, documentSql = 'document_id'): Clause | null {
	const number = typedDocumentNumber(search);
	return 3 > number.length
		? null
		: {
				sql: `${documentSql} like ? escape '\\' and ${documentSql} not like '${AUTO_DOCUMENT_PREFIX}%'`,
				params: [containing(number)]
			};
}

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

function whereOf({ search, label }: ContactFilters): { where: string; params: Clause['params'] } {
	const clauses = [listSearchClause(search), labelClause(label)].filter(
		(clause) => null !== clause
	);
	return {
		where: clauses.map((clause) => `(${clause.sql})`).join(' and ') || '1',
		params: clauses.flatMap((clause) => clause.params)
	};
}

function orderOf({ sort, direction }: ContactFilters): string {
	const column = 'phone' === sort ? 'phone' : 'full_name collate nocase';
	return `${column} ${'desc' === direction ? 'desc' : 'asc'}, contacts.id`;
}

const CONTACTS_FROM_SQL = 'from contacts left join employees on employees.contact_id = contacts.id';

async function countContacts(
	db: D1Database,
	{ where, params }: { where: string; params: Clause['params'] }
): Promise<{ total: number; hasRecords: boolean }> {
	const count = await db
		.prepare(
			`select count(*) as total, exists (select 1 from contacts) as has_records
			${CONTACTS_FROM_SQL} where ${where}`
		)
		.bind(...params)
		.first<{ total: number; has_records: number }>();
	return { total: count?.total ?? 0, hasRecords: 1 === count?.has_records };
}

export async function listContacts(
	db: D1Database,
	input: unknown,
	actor: Actor | null
): Promise<ContactPage> {
	requireRole(actor, POLICIES.contacts);
	const labels = await readContactLabels(db);
	const parsed = parseFilters(input, labels);
	const { where, params } = whereOf(parsed);
	const { total, hasRecords } = await countContacts(db, { where, params });
	const { page, pageCount, offset } = paginate(total, parsed.page, PAGE_SIZE);
	const filters = { ...parsed, page };
	const { results } = await db
		.prepare(
			`select contacts.id, full_name, phone, contacts.whatsapp, labels, employees.id is not null as is_employee,
			${hasNotesSql('CONTACT')} as has_notes
			${CONTACTS_FROM_SQL} where ${where}
			order by ${orderOf(parsed)} limit ? offset ?`
		)
		.bind(...params, PAGE_SIZE, offset)
		.all<SummaryRow>();
	return {
		contacts: results.map(toSummary),
		hasRecords,
		total,
		pageCount,
		filters,
		labels
	};
}

export type NewClient = {
	phone: string | null;
	whatsapp: string | null;
	fullName: string;
	documentId: string;
};

export function newClientStatements(
	db: D1Database,
	actor: Actor,
	client: NewClient
): D1PreparedStatement[] {
	const { phone, whatsapp, fullName, documentId } = client;
	const columns = draftColumns(null, {
		fields: { phone, whatsapp, full_name: fullName, document_id: documentId }
	});
	return contactStatements(db, actor, { current: null, columns: columns! });
}

export type ClientCandidate = {
	id: number;
	fullName: string;
	phone: string | null;
	whatsapp: string | null;
	address1: string | null;
	address2: string | null;
	isBanned: boolean;
};

export function toClientCandidate(contact: Contact): ClientCandidate {
	const { id, fullName, phone, whatsapp, address1, address2, labels } = contact;
	return { id, fullName, phone, whatsapp, address1, address2, isBanned: labels.includes(BANNED) };
}

export async function isBannedClient(db: D1Database, id: number): Promise<boolean> {
	return (await findBannedClients(db, [id])).has(id);
}

export async function findBannedClients(db: D1Database, ids: number[]): Promise<Set<number>> {
	const { results } = await db
		.prepare(
			`select id from contacts where id ${IN_IDS_SQL}
			and exists (select 1 from json_each(contacts.labels) where value = ?)`
		)
		.bind(JSON.stringify(ids), BANNED)
		.all<{ id: number }>();
	return new Set(results.map((row) => row.id));
}

const CLIENT_TEXT_SQL = foldedSql(
	`full_name || ' ' || coalesce(json_extract(attributes, '$.address_1'), '') || ' ' ||
	coalesce(json_extract(attributes, '$.address_2'), '')`
);

const CLIENT_MATCHES = 10;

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
			`select id, phone, whatsapp, full_name, document_id, labels, attributes, 0 as is_employee, 0 as is_employed
			from contacts where (${clause.sql}) order by full_name collate nocase, id limit ?`
		)
		.bind(...clause.params, CLIENT_MATCHES)
		.all<ContactRow>();
	return results.map(toContact).map(toClientCandidate);
}

export type Transporter = {
	id: number;
	fullName: string;
	phone: string | null;
	whatsapp: string | null;
};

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
	changed: { before: ContactLabel[]; after: ContactLabel[] };
	contactStatements?: D1PreparedStatement[];
};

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
