import { isHttpError } from '@sveltejs/kit';
import type { DatabaseSync } from 'node:sqlite';
import { beforeEach, expect, test } from 'vitest';
import { toDialTime } from '#lib/datetime.ts';
import { getSettingInput, type SettingModule } from '#lib/settings.ts';
import { ADMIN, createFixture, DRIVER, MANAGER, SALES, WAREHOUSE, payPayroll } from '../db/fixture';
import { createMemoryD1 } from '../db/memory-d1';
import { CHECK_FIELDS } from '../../check-fields';
import type { VacationSeason } from '#lib/vacation-seasons.ts';
import { openWeek, saveDraft } from './payroll';
import {
	getBreB,
	getHelp,
	getSignature,
	getHolidays,
	getSystemSettings,
	getTerms,
	getVacationSeasons,
	overrideFrozenHoliday,
	updateBreB,
	updateHelp,
	updateHolidays,
	updateSystemSettings,
	updateTerms,
	updateVacationSeasons,
	type Holiday,
	type SystemSettingKey,
	type SystemSettings
} from './settings';

const modules: SettingModule[] = ['COMPANY', 'QUOTES', 'PAYROLL'];

let fixture: ReturnType<typeof createFixture>;
let db: D1Database;
let database: DatabaseSync;

beforeEach(() => {
	fixture = createFixture();
	({ db, database } = fixture);
});

function toForm(values: Partial<SystemSettings>): Record<string, string> {
	return Object.fromEntries(
		Object.entries(values).flatMap(([key, value = '']) => {
			if ('clock' !== getSettingInput(key as SystemSettingKey)) {
				return [[key, value]];
			}
			return Object.entries(toDialTime(value)).map(([field, part]) => [`${key}.${field}`, part]);
		})
	);
}

function readValue(key: string) {
	return database.prepare('select value, updated_by from settings where key = ?').get(key);
}

function readEvents() {
	return database
		.prepare(
			"select entity_type, entity_id, entity_key, action, before, after from events where entity_type = 'SETTINGS'"
		)
		.all();
}

test('only ADMIN and MANAGER read or edit the settings', async () => {
	const refusals = [
		getSystemSettings(db, modules, SALES).catch((caught) => caught),
		updateSystemSettings(db, { modules, values: {} }, SALES).catch((caught) => caught)
	];
	for (const refusal of await Promise.all(refusals)) {
		expect(isHttpError(refusal, 403)).toBe(true);
	}
});

test('the settings come in the screen order, without the holidays, left to their own editor', async () => {
	const values = await getSystemSettings(db, modules, MANAGER);
	expect(values).not.toHaveProperty('PAYROLL_HOLIDAYS');
	const keys = Object.keys(values);
	expect(keys.indexOf('PAYROLL_NIGHT_START')).toBeLessThan(keys.indexOf('PAYROLL_NIGHT_END'));
	expect(values.PAYROLL_MINIMUM_WAGE).toBe('1750905');
});

test('saving the settings unchanged writes nothing', async () => {
	const form = toForm(await getSystemSettings(db, modules, MANAGER));
	expect(await updateSystemSettings(db, { modules, values: form }, MANAGER)).toEqual({ ok: true });
	expect(readEvents()).toEqual([]);
});

test('each changed key is saved as typed and logs its own SETTINGS event by key', async () => {
	const form = {
		...toForm(await getSystemSettings(db, modules, MANAGER)),
		PAYROLL_MINIMUM_WAGE: '1.800.000',
		'PAYROLL_NIGHT_START.hour': '9',
		'PAYROLL_NIGHT_START.minute': '30',
		'PAYROLL_NIGHT_START.period': 'pm'
	};
	expect(await updateSystemSettings(db, { modules, values: form }, MANAGER)).toEqual({ ok: true });
	expect(readValue('PAYROLL_MINIMUM_WAGE')).toEqual({ value: '1800000', updated_by: 'manager' });
	expect(readValue('PAYROLL_NIGHT_START')).toMatchObject({ value: '21:30' });
	expect(readEvents()).toEqual([
		{
			entity_type: 'SETTINGS',
			entity_id: null,
			entity_key: 'PAYROLL_MINIMUM_WAGE',
			action: 'EDITED',
			before: '{"value":"1750905"}',
			after: '{"value":"1800000"}'
		},
		expect.objectContaining({ entity_key: 'PAYROLL_NIGHT_START', after: '{"value":"21:30"}' })
	]);
});

test('an invalid field saves nothing and comes back with its message', async () => {
	const form = {
		...toForm(await getSystemSettings(db, modules, MANAGER)),
		COMPANY_NAME: 'Banquetes C',
		PAYROLL_HOURS_PER_MONTH: '',
		'PAYROLL_NIGHT_END.hour': '13'
	};
	expect(await updateSystemSettings(db, { modules, values: form }, MANAGER)).toEqual({
		ok: false,
		message: CHECK_FIELDS,
		errors: {
			PAYROLL_HOURS_PER_MONTH: 'Escribe un número entero mayor que cero',
			PAYROLL_NIGHT_END: 'Escribe la hora, de 1 a 12'
		}
	});
	expect(readValue('COMPANY_NAME')).toMatchObject({ value: 'Banquetes Consuelo C' });
	expect(readEvents()).toEqual([]);
});

test('an empty WhatsApp is refused; a valid one is stored normalized', async () => {
	const form = toForm(await getSystemSettings(db, modules, MANAGER));
	expect(
		await updateSystemSettings(db, { modules, values: { ...form, COMPANY_WHATSAPP: ' ' } }, MANAGER)
	).toMatchObject({ ok: false, errors: { COMPANY_WHATSAPP: expect.any(String) } });
	expect(readValue('COMPANY_WHATSAPP')).toEqual({ value: '573006113392', updated_by: 'system' });
	const typed = { ...form, COMPANY_WHATSAPP: '310 555 0142' };
	expect(await updateSystemSettings(db, { modules, values: typed }, MANAGER)).toEqual({ ok: true });
	expect(readValue('COMPANY_WHATSAPP')).toEqual({ value: '573105550142', updated_by: 'manager' });
});

test('each tab reads and saves only its own modules: Nómina ignores a general field', async () => {
	const values = await getSystemSettings(db, ['PAYROLL'], MANAGER);
	expect(values).not.toHaveProperty('COMPANY_NAME');
	expect(values).toHaveProperty('PAYROLL_MINIMUM_WAGE');
	const form = { ...toForm(values), COMPANY_NAME: '' };
	expect(await updateSystemSettings(db, { modules: ['PAYROLL'], values: form }, MANAGER)).toEqual({
		ok: true
	});
	expect(readValue('COMPANY_NAME')).toMatchObject({ value: 'Banquetes Consuelo C' });
	expect(readEvents()).toEqual([]);
});

test("changing a quote's validity moves no existing quote's «Válida hasta»", async () => {
	await fixture.quote();
	await fixture.quote({ valid_until: '2030-01-31' });
	const readValidity = () =>
		database
			.prepare(
				"select id, json_extract(attributes, '$.valid_until') as valid_until from quotes order by id"
			)
			.all();
	const before = readValidity();
	const form = {
		...toForm(await getSystemSettings(db, modules, MANAGER)),
		QUOTES_VALIDITY_DAYS: '15'
	};
	expect(await updateSystemSettings(db, { modules, values: form }, MANAGER)).toEqual({ ok: true });
	expect(readValue('QUOTES_VALIDITY_DAYS')).toMatchObject({ value: '15' });
	expect(before).toHaveLength(2);
	expect(readValidity()).toEqual(before);
});

async function settle(periodStart: string, status: 'DRAFT' | 'PAID') {
	const { employeeId } = await fixture.employee({ roles: ['WAREHOUSE'] });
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
			? await payPayroll(db, { ...form, payment_method: 'CASH' })
			: await saveDraft(db, form, MANAGER);
	if (!result.ok) {
		throw new Error(result.message);
	}
}

function readHolidays(): Holiday[] {
	return JSON.parse(String(readValue('PAYROLL_HOLIDAYS')?.value));
}

function postOpen(holidays: Holiday[], freezeLine: string) {
	return { holidays: JSON.stringify(holidays.filter(({ date }) => date > freezeLine)) };
}

test('the freeze line is the Friday ending the latest PAID settlement extra hours; drafts move nothing', async () => {
	expect((await getHolidays(db, MANAGER)).freezeLine).toBeNull();
	await settle('2026-08-31', 'PAID');
	await settle('2026-10-05', 'PAID');
	await settle('2026-10-12', 'DRAFT');
	const editor = await getHolidays(db, MANAGER);
	expect(editor.freezeLine).toBe('2026-10-09');
	expect(editor.canOverrideFreeze).toBe(false);
	expect((await getHolidays(db, ADMIN)).canOverrideFreeze).toBe(true);
	const refusal = await getHolidays(db, SALES).catch((caught: unknown) => caught);
	expect(isHttpError(refusal, 403)).toBe(true);
});

test('saving the holidays keeps the closed ones and logs a SETTINGS event by key', async () => {
	await settle('2026-10-05', 'PAID');
	const before = readHolidays();
	const added = { date: '2027-02-15', label: 'Festivo local' };
	const open = before.filter(({ date }) => date > '2026-10-09' && '2026-11-02' !== date);
	const input = { holidays: JSON.stringify([added, ...open]) };
	expect(await updateHolidays(db, input, MANAGER)).toEqual({ ok: true });
	const after = readHolidays();
	expect(after).toContainEqual(added);
	expect(after).not.toContainEqual(expect.objectContaining({ date: '2026-11-02' }));
	expect(after.filter(({ date }) => date <= '2026-10-09')).toEqual(
		before.filter(({ date }) => date <= '2026-10-09')
	);
	expect(readEvents()).toEqual([
		expect.objectContaining({
			entity_type: 'SETTINGS',
			entity_id: null,
			entity_key: 'PAYROLL_HOLIDAYS',
			action: 'EDITED'
		})
	]);
});

test('saving the holidays unchanged writes nothing', async () => {
	await settle('2026-10-05', 'PAID');
	expect(await updateHolidays(db, postOpen(readHolidays(), '2026-10-09'), MANAGER)).toEqual({
		ok: true
	});
	expect(readEvents()).toEqual([]);
});

test('the editor refuses a date on or before the freeze line, for ADMIN too', async () => {
	await settle('2026-10-05', 'PAID');
	const open = JSON.parse(postOpen(readHolidays(), '2026-10-09').holidays);
	const input = { holidays: JSON.stringify([{ date: '2026-10-09', label: 'Puente' }, ...open]) };
	for (const actor of [MANAGER, ADMIN]) {
		expect(await updateHolidays(db, input, actor)).toEqual({
			ok: false,
			message: 'El vie 9 oct 2026 está en una nómina pagada: no se puede agregar ni cambiar',
			errors: {}
		});
	}
	expect(readEvents()).toEqual([]);
});

test('the editor refuses a repeated date or a holiday without a name', async () => {
	const holidays = readHolidays();
	const repeated = { holidays: JSON.stringify([...holidays, holidays[0]]) };
	expect(await updateHolidays(db, repeated, MANAGER)).toEqual({
		ok: false,
		message: 'Esa fecha ya está en la lista',
		errors: {}
	});
	const unnamed = { holidays: JSON.stringify([{ date: '2027-03-22', label: ' ' }]) };
	expect(await updateHolidays(db, unnamed, MANAGER)).toEqual({
		ok: false,
		message: 'Escribe el nombre del festivo',
		errors: {}
	});
});

test('only ADMIN changes a closed holiday, and only with a reason, kept on the event', async () => {
	await settle('2026-10-05', 'PAID');
	const input = { original: '2026-05-18', date: '2026-05-19', label: 'Ascensión del Señor' };
	const refusal = await overrideFrozenHoliday(db, { ...input, reason: 'x' }, MANAGER).catch(
		(caught: unknown) => caught
	);
	expect(isHttpError(refusal, 403)).toBe(true);
	expect(await overrideFrozenHoliday(db, { ...input, reason: ' ' }, ADMIN)).toEqual({
		ok: false,
		message: CHECK_FIELDS,
		errors: { reason: 'Escribe el motivo del cambio' }
	});
	expect(readEvents()).toEqual([]);

	const reason = 'El festivo se trasladó por decreto';
	expect(await overrideFrozenHoliday(db, { ...input, reason }, ADMIN)).toEqual({ ok: true });
	const holidays = readHolidays();
	expect(holidays).toContainEqual({ date: '2026-05-19', label: 'Ascensión del Señor' });
	expect(holidays).not.toContainEqual(expect.objectContaining({ date: '2026-05-18' }));
	expect(JSON.stringify(holidays)).not.toContain(reason);
	const event = database
		.prepare("select entity_key, action, reason from events where entity_type = 'SETTINGS'")
		.get();
	expect(event).toEqual({ entity_key: 'PAYROLL_HOLIDAYS', action: 'EDITED', reason });
});

test('ADMIN removes a closed holiday with a reason; an open date is not an override', async () => {
	await settle('2026-10-05', 'PAID');
	const ascension = { date: '2026-05-18', label: 'Ascensión del Señor' };
	const removal = { original: '2026-05-18', ...ascension, remove: 'true', reason: 'No aplica' };
	expect(await overrideFrozenHoliday(db, removal, ADMIN)).toEqual({ ok: true });
	expect(readHolidays()).not.toContainEqual(expect.objectContaining({ date: '2026-05-18' }));
	const open = { ...removal, original: '2026-11-02' };
	expect(await overrideFrozenHoliday(db, open, ADMIN)).toEqual({
		ok: false,
		message: 'Esa fecha no está en una nómina pagada',
		errors: {}
	});
});

test('every login reads the help; with no session it is a 401', async () => {
	for (const actor of [WAREHOUSE, DRIVER, SALES]) {
		const help = await getHelp(db, actor);
		expect(help.text).toMatch(/^Bienvenido/);
		expect(help.updatedAt).toBeNull();
	}
	expect(isHttpError(await getHelp(db, null).catch((caught) => caught), 401)).toBe(true);
});

test('only ADMIN and MANAGER save the help; anyone else gets a 403 and changes nothing', async () => {
	const { text } = await getHelp(db, MANAGER);
	for (const actor of [SALES, WAREHOUSE, DRIVER]) {
		const refusal = await updateHelp(db, { text: '## Otra' }, actor).catch((caught) => caught);
		expect(isHttpError(refusal, 403)).toBe(true);
	}
	expect(readValue('HELP_FAQ')).toEqual({ value: text, updated_by: 'system' });
	expect(readEvents()).toEqual([]);
});

test('saving the help writes the text and its EDITED event, which dates «Actualizado»', async () => {
	const { text } = await getHelp(db, MANAGER);
	expect(await updateHelp(db, { text: '## ¿Qué hago al llegar?\n\nMarca.' }, MANAGER)).toEqual({
		ok: true
	});
	expect(readValue('HELP_FAQ')).toEqual({
		value: '## ¿Qué hago al llegar?\n\nMarca.',
		updated_by: 'manager'
	});
	expect(readEvents()).toEqual([
		{
			entity_type: 'SETTINGS',
			entity_id: null,
			entity_key: 'HELP_FAQ',
			action: 'EDITED',
			before: JSON.stringify({ value: text }),
			after: JSON.stringify({ value: '## ¿Qué hago al llegar?\n\nMarca.' })
		}
	]);
	expect((await getHelp(db, WAREHOUSE)).updatedAt).toEqual(expect.any(Number));
});

test('saving the help unchanged writes nothing', async () => {
	const { text } = await getHelp(db, ADMIN);
	expect(await updateHelp(db, { text }, ADMIN)).toEqual({ ok: true });
	expect(await updateHelp(db, { text: text.replaceAll('\n', '\r\n') }, ADMIN)).toEqual({
		ok: true
	});
	expect(readEvents()).toEqual([]);
});

test('an empty or too-long help saves nothing and comes back with its message', async () => {
	expect(await updateHelp(db, { text: '  \n ' }, MANAGER)).toEqual({
		ok: false,
		message: 'Escribe el texto de la ayuda',
		errors: {}
	});
	expect(await updateHelp(db, { text: 'a'.repeat(50_001) }, MANAGER)).toEqual({
		ok: false,
		message: 'La ayuda no puede pasar de 50.000 caracteres',
		errors: {}
	});
	expect(readEvents()).toEqual([]);
});

test('the generic settings leave the help out and ignore a HELP_FAQ field', async () => {
	const values = await getSystemSettings(db, modules, MANAGER);
	expect(values).not.toHaveProperty('HELP_FAQ');
	const { text } = await getHelp(db, MANAGER);
	const form = { ...toForm(values), HELP_FAQ: '## Otra' };
	expect(await updateSystemSettings(db, { modules, values: form }, MANAGER)).toEqual({ ok: true });
	expect(readValue('HELP_FAQ')).toMatchObject({ value: text });
	expect(readEvents()).toEqual([]);
});

test('the terms start empty; only ADMIN and MANAGER read or save them', async () => {
	expect(await getTerms(db, MANAGER)).toBe('');
	for (const actor of [SALES, WAREHOUSE, DRIVER]) {
		expect(isHttpError(await getTerms(db, actor).catch((caught) => caught), 403)).toBe(true);
		const refusal = await updateTerms(db, { text: '## Depósito' }, actor).catch((caught) => caught);
		expect(isHttpError(refusal, 403)).toBe(true);
	}
	expect(readValue('TERMS_CONDITIONS')).toEqual({ value: '', updated_by: 'system' });
	expect(readEvents()).toEqual([]);
});

test('saving the terms writes the text and its EDITED event; emptying them is a save too', async () => {
	expect(await updateTerms(db, { text: '## Depósito\r\n\r\nSe devuelve.' }, ADMIN)).toEqual({
		ok: true
	});
	expect(readValue('TERMS_CONDITIONS')).toEqual({
		value: '## Depósito\n\nSe devuelve.',
		updated_by: 'admin'
	});
	expect(await updateTerms(db, { text: '  \n ' }, ADMIN)).toEqual({ ok: true });
	expect(readValue('TERMS_CONDITIONS')).toMatchObject({ value: '' });
	expect(readEvents()).toEqual([
		expect.objectContaining({
			entity_key: 'TERMS_CONDITIONS',
			action: 'EDITED',
			before: JSON.stringify({ value: '' }),
			after: JSON.stringify({ value: '## Depósito\n\nSe devuelve.' })
		}),
		expect.objectContaining({
			entity_key: 'TERMS_CONDITIONS',
			before: JSON.stringify({ value: '## Depósito\n\nSe devuelve.' }),
			after: JSON.stringify({ value: '' })
		})
	]);
});

test('too-long terms save nothing; the generic settings ignore a TERMS_CONDITIONS field', async () => {
	expect(await updateTerms(db, { text: 'a'.repeat(10_001) }, MANAGER)).toEqual({
		ok: false,
		message: 'Los términos no pueden pasar de 10.000 caracteres',
		errors: {}
	});
	const values = await getSystemSettings(db, modules, MANAGER);
	expect(values).not.toHaveProperty('TERMS_CONDITIONS');
	const form = { ...toForm(values), TERMS_CONDITIONS: '## Otra' };
	expect(await updateSystemSettings(db, { modules, values: form }, MANAGER)).toEqual({ ok: true });
	expect(readValue('TERMS_CONDITIONS')).toMatchObject({ value: '' });
	expect(readEvents()).toEqual([]);
});

const PNG_URL = `data:image/png;base64,${Buffer.from('png bytes').toString('base64')}`;
const SVG_URL = `data:image/svg+xml;base64,${Buffer.from('<svg></svg>').toString('base64')}`;

test('Bre-B starts empty; only ADMIN and MANAGER read or save it', async () => {
	expect(await getBreB(db, MANAGER)).toEqual({ qr: '', key: '' });
	for (const actor of [SALES, WAREHOUSE, DRIVER]) {
		expect(isHttpError(await getBreB(db, actor).catch((caught) => caught), 403)).toBe(true);
		const refusal = await updateBreB(db, { qr: '', key: '' }, actor).catch((caught) => caught);
		expect(isHttpError(refusal, 403)).toBe(true);
	}
	expect(readEvents()).toEqual([]);
});

test('Bre-B saves a png or svg data URL and a trimmed llave, with events; empty clears both', async () => {
	expect(await updateBreB(db, { qr: PNG_URL, key: '  @consuelo  ' }, ADMIN)).toEqual({ ok: true });
	expect(await getBreB(db, MANAGER)).toEqual({ qr: PNG_URL, key: '@consuelo' });
	expect(await updateBreB(db, { qr: SVG_URL, key: '@consuelo' }, ADMIN)).toEqual({ ok: true });
	expect(readValue('BREB_QR')).toMatchObject({ value: SVG_URL, updated_by: 'admin' });
	expect(await updateBreB(db, { qr: '', key: '' }, MANAGER)).toEqual({ ok: true });
	expect(await getBreB(db, MANAGER)).toEqual({ qr: '', key: '' });
	expect(readEvents().map((event) => event.entity_key)).toEqual([
		'BREB_QR',
		'BREB_KEY',
		'BREB_QR',
		'BREB_QR',
		'BREB_KEY'
	]);
});

test('Bre-B saved with no changes writes nothing, adds no event and succeeds', async () => {
	await updateBreB(db, { qr: PNG_URL, key: '@consuelo' }, ADMIN);
	const events = readEvents().length;
	const before = readValue('BREB_QR');
	expect(await updateBreB(db, { qr: PNG_URL, key: '@consuelo' }, ADMIN)).toEqual({ ok: true });
	expect(readEvents()).toHaveLength(events);
	expect(readValue('BREB_QR')).toEqual(before);
});

test('Bre-B refuses a wrong type, an over-200 KB image and a llave over 50 characters, saving nothing', async () => {
	const jpeg = `data:image/jpeg;base64,${Buffer.from('x').toString('base64')}`;
	const html = `data:text/html;base64,${Buffer.from('<script>').toString('base64')}`;
	const big = `data:image/png;base64,${Buffer.alloc(200 * 1024 + 1).toString('base64')}`;
	const edge = `data:image/png;base64,${Buffer.alloc(200 * 1024).toString('base64')}`;
	for (const qr of [jpeg, html, big, 'https://example.com/qr.png']) {
		expect(await updateBreB(db, { qr, key: '' }, ADMIN)).toMatchObject({
			ok: false,
			errors: { qr: expect.any(String) }
		});
	}
	expect(await updateBreB(db, { qr: '', key: 'a'.repeat(51) }, ADMIN)).toMatchObject({
		ok: false,
		errors: { key: expect.any(String) }
	});
	expect(await getBreB(db, ADMIN)).toEqual({ qr: '', key: '' });
	expect(await updateBreB(db, { qr: edge, key: 'a'.repeat(50) }, ADMIN)).toEqual({ ok: true });
});

test('the generic settings ignore the Bre-B keys', async () => {
	const values = await getSystemSettings(db, modules, MANAGER);
	expect(values).not.toHaveProperty('BREB_QR');
	expect(values).not.toHaveProperty('BREB_KEY');
});

test('a PAID run sent back to DRAFT lifts the festivos freeze for everyone', async () => {
	await settle('2026-10-05', 'PAID');
	expect((await getHolidays(db, MANAGER)).freezeLine).toBe('2026-10-09');
	database.prepare("update payroll_runs set status = 'DRAFT'").run();
	expect((await getHolidays(db, MANAGER)).freezeLine).toBeNull();
});

function readSeasons(): VacationSeason[] {
	return JSON.parse(String(readValue('ORDERS_VACATION_SEASONS')?.value));
}

function postSeasons(seasons: unknown) {
	return { seasons: JSON.stringify(seasons) };
}

test('the vacation seasons start empty, and only ADMIN and MANAGER read or save them', async () => {
	expect(await getVacationSeasons(db, MANAGER)).toEqual([]);
	expect(await getVacationSeasons(db, ADMIN)).toEqual([]);
	const refusals = [
		getVacationSeasons(db, SALES).catch((caught: unknown) => caught),
		updateVacationSeasons(db, postSeasons([]), SALES).catch((caught: unknown) => caught)
	];
	for (const refusal of await Promise.all(refusals)) {
		expect(isHttpError(refusal, 403)).toBe(true);
	}
});

test('saving the vacation seasons sorts them by start and logs a SETTINGS event by key', async () => {
	const later = { from: '2027-12-23', to: '2028-01-17' };
	const earlier = { from: '2026-12-23', to: '2027-01-18' };
	expect(await updateVacationSeasons(db, postSeasons([later, earlier]), ADMIN)).toEqual({
		ok: true
	});
	expect(readSeasons()).toEqual([earlier, later]);
	expect(await getVacationSeasons(db, MANAGER)).toEqual([earlier, later]);
	expect(readEvents()).toEqual([
		expect.objectContaining({
			entity_type: 'SETTINGS',
			entity_key: 'ORDERS_VACATION_SEASONS',
			action: 'EDITED'
		})
	]);
});

test('an empty list of vacation seasons saves, and removes the saved ones', async () => {
	await updateVacationSeasons(db, postSeasons([{ from: '2026-12-23', to: '2027-01-18' }]), ADMIN);
	expect(await updateVacationSeasons(db, postSeasons([]), MANAGER)).toEqual({ ok: true });
	expect(readSeasons()).toEqual([]);
});

test('a vacation season ending before it starts is refused under its index', async () => {
	const input = postSeasons([
		{ from: '2026-12-23', to: '2027-01-18' },
		{ from: '2027-06-10', to: '2027-06-09' }
	]);
	expect(await updateVacationSeasons(db, input, ADMIN)).toEqual({
		ok: false,
		message: CHECK_FIELDS,
		errors: { 1: 'La fecha final no puede ser anterior a la inicial' }
	});
	expect(readSeasons()).toEqual([]);
});

test('an overlap is refused on the later range of the pair, sharing a day included', async () => {
	const overlapping = postSeasons([
		{ from: '2026-12-23', to: '2027-01-18' },
		{ from: '2027-01-18', to: '2027-02-01' }
	]);
	expect(await updateVacationSeasons(db, overlapping, ADMIN)).toEqual({
		ok: false,
		message: CHECK_FIELDS,
		errors: { 1: 'Se cruza con otra temporada' }
	});
	const unsorted = postSeasons([
		{ from: '2027-01-18', to: '2027-02-01' },
		{ from: '2026-12-23', to: '2027-01-18' }
	]);
	expect(await updateVacationSeasons(db, unsorted, ADMIN)).toEqual({
		ok: false,
		message: CHECK_FIELDS,
		errors: { 0: 'Se cruza con otra temporada' }
	});
	expect(readSeasons()).toEqual([]);
});

test('a vacation season missing a date is refused under its index', async () => {
	const input = postSeasons([{ from: '', to: '2027-01-18' }]);
	expect(await updateVacationSeasons(db, input, ADMIN)).toEqual({
		ok: false,
		message: CHECK_FIELDS,
		errors: { 0: 'Escoge la fecha' }
	});
});

const signatureModules: SettingModule[] = ['COMPANY', 'QUOTES', 'RECEIVABLES'];

async function saveSignature(signature: string | undefined, actor = ADMIN) {
	const values = toForm(await getSystemSettings(db, signatureModules, actor));
	return updateSystemSettings(
		db,
		{ modules: signatureModules, values, signature: postedSignature(signature) },
		actor
	);
}

function postedSignature(dataUrl: string | undefined) {
	const [, type, base64] = dataUrl?.match(/^data:(.+);base64,(.*)$/) ?? [];
	return {
		file: undefined === type ? null : new File([Buffer.from(base64, 'base64')], 'firma', { type }),
		isCleared: '' === dataUrl
	};
}

test('the signature starts empty and the generic settings ignore it', async () => {
	expect(await getSignature(db, MANAGER)).toBe('');
	expect(await getSystemSettings(db, signatureModules, MANAGER)).not.toHaveProperty(
		'RECEIVABLES_SIGNATURE'
	);
	for (const actor of [SALES, WAREHOUSE, DRIVER]) {
		expect(isHttpError(await getSignature(db, actor).catch((caught) => caught), 403)).toBe(true);
	}
});

test('a database without the settings defaults reads the signature as empty', async () => {
	const { db: bare } = createMemoryD1();
	expect(await getSignature(bare, MANAGER)).toBe('');
});

test('a png or svg signature saves, a cleared one empties it, none keeps it', async () => {
	expect(await saveSignature(PNG_URL)).toEqual({ ok: true });
	expect(await getSignature(db, ADMIN)).toBe(PNG_URL);
	expect(await saveSignature(undefined)).toEqual({ ok: true });
	expect(await getSignature(db, ADMIN)).toBe(PNG_URL);
	expect(await saveSignature(SVG_URL)).toEqual({ ok: true });
	expect(readValue('RECEIVABLES_SIGNATURE')).toMatchObject({ value: SVG_URL, updated_by: 'admin' });
	expect(await saveSignature('')).toEqual({ ok: true });
	expect(await getSignature(db, ADMIN)).toBe('');
});

test('a signature saves and clears on a database whose settings lack the signature row', async () => {
	const { db: bare } = createMemoryD1();
	const save = (signature: string) =>
		updateSystemSettings(
			bare,
			{ modules: [], values: {}, signature: postedSignature(signature) },
			ADMIN
		);
	expect(await save(PNG_URL)).toEqual({ ok: true });
	expect(await getSignature(bare, ADMIN)).toBe(PNG_URL);
	expect(await save('')).toEqual({ ok: true });
	expect(await getSignature(bare, ADMIN)).toBe('');
});

test('a wrong type or a signature over 200 KB is refused with the signature messages, saving nothing', async () => {
	const jpeg = `data:image/jpeg;base64,${Buffer.from('x').toString('base64')}`;
	const big = `data:image/png;base64,${Buffer.alloc(200 * 1024 + 1).toString('base64')}`;
	const edge = `data:image/png;base64,${Buffer.alloc(200 * 1024).toString('base64')}`;
	expect(await saveSignature(jpeg)).toMatchObject({
		ok: false,
		errors: { RECEIVABLES_SIGNATURE: 'La firma debe ser una imagen PNG o SVG' }
	});
	expect(await saveSignature(big)).toMatchObject({
		ok: false,
		errors: { RECEIVABLES_SIGNATURE: 'La firma no puede pesar más de 200 KB' }
	});
	expect(await getSignature(db, ADMIN)).toBe('');
	expect(await saveSignature(edge)).toEqual({ ok: true });
});

test('a refused text setting saves neither the text nor the signature, and a refused signature saves no text', async () => {
	const values = toForm(await getSystemSettings(db, signatureModules, ADMIN));
	const bad = { ...values, COMPANY_NAME: '' };
	const refused = await updateSystemSettings(
		db,
		{ modules: signatureModules, values: bad, signature: postedSignature(PNG_URL) },
		ADMIN
	);
	expect(refused).toMatchObject({ ok: false, errors: { COMPANY_NAME: expect.any(String) } });
	expect(await getSignature(db, ADMIN)).toBe('');
	const jpeg = `data:image/jpeg;base64,${Buffer.from('x').toString('base64')}`;
	const renamed = { ...values, COMPANY_NAME: 'Otro nombre' };
	await updateSystemSettings(
		db,
		{ modules: signatureModules, values: renamed, signature: postedSignature(jpeg) },
		ADMIN
	);
	expect(readValue('COMPANY_NAME')).not.toMatchObject({ value: 'Otro nombre' });
});
