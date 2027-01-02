import { z } from 'zod';
import { formatLongDay, toClockTime } from '#lib/datetime.ts';
import { getSettingInput, SETTINGS, type SettingKey, type SettingModule } from '#lib/settings.ts';
import type { Holiday } from '#lib/holidays.ts';
import { POLICIES } from '#lib/roles.ts';
import { hasAnyRole, requireRole, type Actor } from '../actor';
import { auditedUpdate, nowInSeconds } from '../audit';
import { toDataUrl } from '../data-url';
import { dialTimeShape } from '../clock-time-schema';
import { holidaysSchema, SETTING_SCHEMAS, vacationSeasonsSchema } from '../setting-schemas';
import { fieldsRefusal, invalid, messageRefusal, type SaveResult } from '../result';
import { findLatestPaidRunEnd, isFrozen } from './payroll-freeze';

const OWN_EDITOR_KEYS = [
	'PAYROLL_HOLIDAYS',
	'ORDERS_VACATION_SEASONS',
	'HELP_FAQ',
	'TERMS_CONDITIONS',
	'CONTACTS_LABELS',
	'BREB_QR',
	'BREB_KEY',
	'RECEIVABLES_SIGNATURE',
	'CASH_NEXT_INFLOW_RECEIPT',
	'CASH_NEXT_OUTFLOW_RECEIPT'
] as const;

export type SystemSettingKey = Exclude<SettingKey, (typeof OWN_EDITOR_KEYS)[number]>;

const SYSTEM_SETTING_KEYS = (Object.keys(SETTINGS) as SettingKey[]).filter(
	(key): key is SystemSettingKey => !(OWN_EDITOR_KEYS as readonly SettingKey[]).includes(key)
);

export type SystemSettings = Record<SystemSettingKey, string>;

const formSchema = z.record(z.string(), z.string());

type ParsedField = { value: string } | { message: string };

function keysOf(modules: SettingModule[]) {
	return SYSTEM_SETTING_KEYS.filter((key) => modules.includes(SETTINGS[key].module));
}

export async function getSystemSettings(
	db: D1Database,
	modules: SettingModule[],
	actor: Actor | null
): Promise<Partial<SystemSettings>> {
	requireRole(actor, POLICIES.settings);
	const keys = keysOf(modules);
	const current = await findSystemSettings(db, keys);
	return Object.fromEntries(keys.map((key) => [key, current[key]]));
}

type SignatureInput = { file: FormDataEntryValue | null; isCleared: boolean };

async function readPostedSignature(input: SignatureInput | undefined): Promise<string | undefined> {
	if (input?.file instanceof File && input.file.size > 0) {
		return toDataUrl(input.file);
	}
	return input?.isCleared ? '' : undefined;
}

type SettingChange = { key: string; before: string; after: string };

export async function updateSystemSettings(
	db: D1Database,
	{
		modules,
		values,
		signature
	}: { modules: SettingModule[]; values: unknown; signature?: SignatureInput },
	actor: Actor | null
): Promise<SaveResult> {
	requireRole(actor, POLICIES.settings);
	const form = formSchema.parse(values);
	const fields = keysOf(modules).map((key) => ({ key, parsed: parseField(key, form) }));
	const parsedSignature = parseSignature(await readPostedSignature(signature));
	const errors: Record<string, string> = collectErrors(fields);
	if (parsedSignature && 'message' in parsedSignature) {
		errors.RECEIVABLES_SIGNATURE = parsedSignature.message;
	}
	if (Object.keys(errors).length > 0) {
		return fieldsRefusal(errors);
	}
	const changes = await settingChanges(db, fields);
	changes.push(...(await signatureChanges(db, parsedSignature)));
	await saveChanges(db, changes, actor);
	return { ok: true };
}

async function settingChanges(
	db: D1Database,
	fields: { key: SystemSettingKey; parsed: ParsedField }[]
): Promise<SettingChange[]> {
	const current = await findSystemSettings(
		db,
		fields.map(({ key }) => key)
	);
	return fields.map(({ key, parsed }) => ({
		key,
		before: current[key],
		after: 'value' in parsed ? parsed.value : current[key]
	}));
}

async function signatureChanges(
	db: D1Database,
	parsed: ParsedField | null
): Promise<SettingChange[]> {
	if (null === parsed || 'message' in parsed) {
		return [];
	}
	return [{ key: 'RECEIVABLES_SIGNATURE', before: await readSignature(db), after: parsed.value }];
}

async function saveChanges(db: D1Database, changes: SettingChange[], actor: Actor) {
	const statements = changes.flatMap(({ key, before, after }) => [
		...('RECEIVABLES_SIGNATURE' === key ? [ensureRow(db, key, actor)] : []),
		...auditedUpdate(db, {
			table: 'settings',
			entityType: 'SETTINGS',
			actor,
			idColumn: 'key',
			id: key,
			current: { value: before },
			changes: { value: after }
		})
	]);
	if (statements.length > 0) {
		await db.batch(statements);
	}
}

function ensureRow(db: D1Database, key: string, actor: Actor): D1PreparedStatement {
	const now = nowInSeconds();
	return db
		.prepare(
			`insert or ignore into settings (key, value, created_at, created_by, updated_at, updated_by) values (?, '', ?, ?, ?, ?)`
		)
		.bind(key, now, actor.username, now, actor.username);
}

function parseSignature(signature: string | undefined): ParsedField | null {
	if (undefined === signature) {
		return null;
	}
	const result = SETTING_SCHEMAS.RECEIVABLES_SIGNATURE.safeParse(signature);
	return result.success ? { value: result.data } : { message: result.error.issues[0].message };
}

async function readSignature(db: D1Database): Promise<string> {
	return (await readSettings(db, ['RECEIVABLES_SIGNATURE'])).RECEIVABLES_SIGNATURE;
}

export async function getSignature(db: D1Database, actor: Actor | null): Promise<string> {
	requireRole(actor, POLICIES.settings);
	return readSignature(db);
}

function collectErrors(fields: { key: SystemSettingKey; parsed: ParsedField }[]) {
	return Object.fromEntries(
		fields.flatMap(({ key, parsed }) => ('message' in parsed ? [[key, parsed.message]] : []))
	);
}

async function findSystemSettings(
	db: D1Database,
	keys: SystemSettingKey[]
): Promise<SystemSettings> {
	if (0 === keys.length) {
		return {} as SystemSettings;
	}
	const { results } = await db
		.prepare(`select key, value from settings where key in (${keys.map(() => '?').join(', ')})`)
		.bind(...keys)
		.all<{ key: string; value: string }>();
	const values = Object.fromEntries(results.map(({ key, value }) => [key, value]));
	const missing = keys.find((key) => undefined === values[key]);
	if (undefined !== missing) {
		throw new Error(`Setting ${missing} is missing: run the settings seed`);
	}
	return values as SystemSettings;
}

type SettingValue<K extends SettingKey> = z.output<(typeof SETTING_SCHEMAS)[K]>;
export type SettingValues<K extends SettingKey> = { [Key in K]: SettingValue<Key> };

const EMPTY_WHEN_MISSING = new Set<SettingKey>(['RECEIVABLES_SIGNATURE']);

export async function readSettings<K extends SettingKey>(
	db: D1Database,
	keys: readonly K[]
): Promise<SettingValues<K>> {
	const { results } = await db
		.prepare(`select key, value from settings where key in (${keys.map(() => '?').join(', ')})`)
		.bind(...keys)
		.all<{ key: string; value: string }>();
	const stored = Object.fromEntries(results.map(({ key, value }) => [key, value]));
	return Object.fromEntries(
		keys.map((key) => [
			key,
			SETTING_SCHEMAS[key].parse(stored[key] ?? (EMPTY_WHEN_MISSING.has(key) ? '' : undefined))
		])
	) as SettingValues<K>;
}

function parseField(key: SystemSettingKey, form: Record<string, string>): ParsedField {
	const typed = readTypedValue(key, form);
	if ('message' in typed) {
		return typed;
	}
	const result = SETTING_SCHEMAS[key].safeParse(typed.value);
	return result.success
		? { value: String(result.data) }
		: { message: result.error.issues[0].message };
}

function readTypedValue(key: SystemSettingKey, form: Record<string, string>): ParsedField {
	const input = getSettingInput(key);
	if ('clock' === input) {
		return readClockTime(key, form);
	}
	const typed = form[key] ?? '';
	return { value: 'number' === input ? typed.replace(/\D/g, '') : typed };
}

function readClockTime(key: SystemSettingKey, form: Record<string, string>): ParsedField {
	const result = z.object(dialTimeShape).safeParse({
		hour: form[`${key}.hour`],
		minute: form[`${key}.minute`],
		period: form[`${key}.period`]
	});
	return result.success
		? { value: toClockTime(result.data) }
		: { message: result.error.issues[0].message };
}

export type { Holiday };

export type HolidaysEditor = {
	holidays: Holiday[];
	freezeLine: string | null;
	canOverrideFreeze: boolean;
};

const holidayShape = {
	date: z.iso.date('Escoge la fecha del festivo'),
	label: z.string().trim().min(1, 'Escribe el nombre del festivo')
};

const openHolidaysSchema = z.object({
	holidays: z
		.string()
		.transform((value, context) => {
			try {
				return JSON.parse(value) as unknown;
			} catch {
				context.addIssue({ code: 'custom', message: 'Revisa la lista de festivos' });
				return z.NEVER;
			}
		})
		.pipe(z.array(z.object(holidayShape)))
});

const overrideSchema = z.object({
	original: z.iso.date(),
	...holidayShape,
	remove: z.literal('true').optional(),
	reason: z.string().trim().min(1, 'Escribe el motivo del cambio')
});

export async function getHolidays(db: D1Database, actor: Actor | null): Promise<HolidaysEditor> {
	requireRole(actor, POLICIES.settings);
	const [holidays, freezeLine] = await Promise.all([findHolidays(db), findLatestPaidRunEnd(db)]);
	return {
		holidays,
		freezeLine,
		canOverrideFreeze: hasAnyRole(actor, POLICIES.overrideClosedDate)
	};
}

export async function updateHolidays(
	db: D1Database,
	input: unknown,
	actor: Actor | null
): Promise<SaveResult> {
	requireRole(actor, POLICIES.settings);
	const parsed = openHolidaysSchema.safeParse(input);
	if (!parsed.success) {
		return messageRefusal(parsed.error.issues[0].message);
	}
	const [current, freezeLine] = await Promise.all([findHolidays(db), findLatestPaidRunEnd(db)]);
	const closed = parsed.data.holidays.find((holiday) => isFrozen(holiday.date, freezeLine));
	if (undefined !== closed) {
		return messageRefusal(`${frozenMessage(closed)}: no se puede agregar ni cambiar`);
	}
	const kept = current.filter((holiday) => isFrozen(holiday.date, freezeLine));
	return saveHolidays(db, { current, holidays: [...kept, ...parsed.data.holidays], actor });
}

export async function overrideFrozenHoliday(
	db: D1Database,
	input: unknown,
	actor: Actor | null
): Promise<SaveResult> {
	requireRole(actor, POLICIES.overrideClosedDate);
	const parsed = overrideSchema.safeParse(input);
	if (!parsed.success) {
		return invalid(parsed.error);
	}
	const { original, reason } = parsed.data;
	const [current, freezeLine] = await Promise.all([findHolidays(db), findLatestPaidRunEnd(db)]);
	if (!current.some((holiday) => original === holiday.date && isFrozen(holiday.date, freezeLine))) {
		return messageRefusal('Esa fecha no está en una nómina pagada');
	}
	const others = current.filter((holiday) => original !== holiday.date);
	const holidays = parsed.data.remove ? others : [...others, toHoliday(parsed.data)];
	return saveHolidays(db, { current, holidays, actor, reason });
}

function toHoliday({ date, label }: Holiday): Holiday {
	return { date, label };
}

function frozenMessage(holiday: Holiday): string {
	return `El ${formatLongDay(holiday.date).toLowerCase()} está en una nómina pagada`;
}

type HolidaysWrite = { current: Holiday[]; holidays: Holiday[]; actor: Actor; reason?: string };

async function saveHolidays(db: D1Database, write: HolidaysWrite): Promise<SaveResult> {
	const sorted = write.holidays.toSorted((first, second) => first.date.localeCompare(second.date));
	if (!holidaysSchema.safeParse(sorted).success) {
		return messageRefusal('Esa fecha ya está en la lista');
	}
	const statements = auditedUpdate(db, {
		table: 'settings',
		entityType: 'SETTINGS',
		actor: write.actor,
		idColumn: 'key',
		id: 'PAYROLL_HOLIDAYS',
		current: { value: JSON.stringify(write.current) },
		changes: { value: JSON.stringify(sorted) },
		reason: write.reason
	});
	if (statements.length > 0) {
		await db.batch(statements);
	}
	return { ok: true };
}

async function findHolidays(db: D1Database): Promise<Holiday[]> {
	return (await readSettings(db, ['PAYROLL_HOLIDAYS'])).PAYROLL_HOLIDAYS;
}

export type VacationSeasons = z.output<typeof vacationSeasonsSchema>;

const MISSING_DATE_MESSAGE = 'Escoge la fecha';

const postedSeasonsSchema = z.object({
	seasons: z
		.string()
		.transform((value, context) => {
			try {
				return JSON.parse(value) as unknown;
			} catch {
				context.addIssue({ code: 'custom', message: 'Revisa la lista de temporadas' });
				return z.NEVER;
			}
		})
		.pipe(
			z.array(
				z.object({
					from: z.iso.date(MISSING_DATE_MESSAGE),
					to: z.iso.date(MISSING_DATE_MESSAGE)
				})
			)
		)
});

export async function getVacationSeasons(
	db: D1Database,
	actor: Actor | null
): Promise<VacationSeasons> {
	requireRole(actor, POLICIES.settings);
	return (await readSettings(db, ['ORDERS_VACATION_SEASONS'])).ORDERS_VACATION_SEASONS;
}

function findSeasonErrors(posted: VacationSeasons): Record<string, string> {
	const errors: Record<string, string> = {};
	posted.forEach((season, index) => {
		if (season.to < season.from) {
			errors[index] = 'La fecha final no puede ser anterior a la inicial';
		}
	});
	const byStart = posted
		.map((season, index) => ({ season, index }))
		.sort((first, second) => first.season.from.localeCompare(second.season.from));
	byStart.forEach(({ season, index }, position) => {
		const before = byStart[position - 1];
		if (undefined !== before && season.from <= before.season.to && !(index in errors)) {
			errors[index] = 'Se cruza con otra temporada';
		}
	});
	return errors;
}

function sortedByStart(seasons: VacationSeasons): VacationSeasons {
	return seasons.toSorted((first, second) => first.from.localeCompare(second.from));
}

function parseRefusal(error: z.ZodError): SaveResult {
	const [issue] = error.issues;
	const [, index] = issue.path;
	return 'number' === typeof index
		? fieldsRefusal({ [index]: issue.message })
		: messageRefusal(issue.message);
}

export async function updateVacationSeasons(
	db: D1Database,
	input: unknown,
	actor: Actor | null
): Promise<SaveResult> {
	requireRole(actor, POLICIES.settings);
	const parsed = postedSeasonsSchema.safeParse(input);
	if (!parsed.success) {
		return parseRefusal(parsed.error);
	}
	const errors = findSeasonErrors(parsed.data.seasons);
	if (Object.keys(errors).length > 0) {
		return fieldsRefusal(errors);
	}
	const statements = auditedUpdate(db, {
		table: 'settings',
		entityType: 'SETTINGS',
		actor,
		idColumn: 'key',
		id: 'ORDERS_VACATION_SEASONS',
		current: { value: JSON.stringify(await getVacationSeasons(db, actor)) },
		changes: { value: JSON.stringify(sortedByStart(parsed.data.seasons)) }
	});
	if (statements.length > 0) {
		await db.batch(statements);
	}
	return { ok: true };
}

export type Help = {
	text: string;
	updatedAt: number | null;
};

type TextKey = 'HELP_FAQ' | 'TERMS_CONDITIONS';

const textFormSchema = z.object({
	text: z.string().transform((text) => text.replaceAll('\r\n', '\n'))
});

export async function getHelp(db: D1Database, actor: Actor | null): Promise<Help> {
	requireRole(actor, POLICIES.anyLogin);
	const [{ HELP_FAQ: text }, row] = await Promise.all([
		readSettings(db, ['HELP_FAQ']),
		db
			.prepare(
				`select max(created_at) as updatedAt from events
				where entity_type = 'SETTINGS' and entity_key = 'HELP_FAQ'`
			)
			.first<{ updatedAt: number | null }>()
	]);
	return { text, updatedAt: row?.updatedAt ?? null };
}

export type BreB = { qr: string; key: string };

export async function getBreB(db: D1Database, actor: Actor | null): Promise<BreB> {
	requireRole(actor, POLICIES.settings);
	return readBreB(db);
}

export async function readBreB(db: D1Database): Promise<BreB> {
	const { BREB_QR: qr, BREB_KEY: key } = await readSettings(db, ['BREB_QR', 'BREB_KEY']);
	return { qr, key };
}

function parseBreB(input: BreB): { value: BreB } | { errors: Record<string, string> } {
	const qr = SETTING_SCHEMAS.BREB_QR.safeParse(input.qr);
	const key = SETTING_SCHEMAS.BREB_KEY.safeParse(input.key);
	if (qr.success && key.success) {
		return { value: { qr: qr.data as string, key: key.data as string } };
	}
	return {
		errors: {
			...(qr.success ? {} : { qr: qr.error.issues[0].message }),
			...(key.success ? {} : { key: key.error.issues[0].message })
		}
	};
}

async function batchNonEmpty(db: D1Database, statements: D1PreparedStatement[]): Promise<void> {
	if (0 < statements.length) {
		await db.batch(statements);
	}
}

export async function updateBreB(
	db: D1Database,
	input: BreB,
	actor: Actor | null
): Promise<SaveResult> {
	requireRole(actor, POLICIES.settings);
	const parsed = parseBreB(input);
	if ('errors' in parsed) {
		return fieldsRefusal(parsed.errors);
	}
	const current = await readBreB(db);
	const changes = {
		BREB_QR: [current.qr, parsed.value.qr],
		BREB_KEY: [current.key, parsed.value.key]
	};
	const statements = Object.entries(changes).flatMap(([key, [before, after]]) =>
		auditedUpdate(db, {
			table: 'settings',
			entityType: 'SETTINGS',
			actor,
			idColumn: 'key',
			id: key,
			current: { value: before },
			changes: { value: after }
		})
	);
	await batchNonEmpty(db, statements);
	return { ok: true };
}

export async function getTerms(db: D1Database, actor: Actor | null): Promise<string> {
	requireRole(actor, POLICIES.settings);
	const { TERMS_CONDITIONS: text } = await readSettings(db, ['TERMS_CONDITIONS']);
	return text;
}

async function updateText(
	db: D1Database,
	{ key, input }: { key: TextKey; input: unknown },
	actor: Actor | null
): Promise<SaveResult> {
	requireRole(actor, POLICIES.settings);
	const parsed = SETTING_SCHEMAS[key].safeParse(textFormSchema.parse(input).text);
	if (!parsed.success) {
		return messageRefusal(parsed.error.issues[0].message);
	}
	const { [key]: current } = await readSettings(db, [key]);
	const statements = auditedUpdate(db, {
		table: 'settings',
		entityType: 'SETTINGS',
		actor,
		idColumn: 'key',
		id: key,
		current: { value: current },
		changes: { value: parsed.data }
	});
	if (statements.length > 0) {
		await db.batch(statements);
	}
	return { ok: true };
}

export async function updateHelp(
	db: D1Database,
	input: unknown,
	actor: Actor | null
): Promise<SaveResult> {
	return updateText(db, { key: 'HELP_FAQ', input }, actor);
}

export async function updateTerms(
	db: D1Database,
	input: unknown,
	actor: Actor | null
): Promise<SaveResult> {
	return updateText(db, { key: 'TERMS_CONDITIONS', input }, actor);
}

export const COMPANY_SETTINGS = ['COMPANY_NAME', 'COMPANY_ADDRESS', 'COMPANY_WHATSAPP'] as const;

export type CompanySettings = SettingValues<(typeof COMPANY_SETTINGS)[number]>;
