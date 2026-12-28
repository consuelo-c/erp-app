import { expect, test } from 'vitest';
import { SETTING_SCHEMAS } from './server/setting-schemas';
import { SETTINGS, type SettingKey } from './settings';

const holidays = SETTING_SCHEMAS.PAYROLL_HOLIDAYS;

function parsesHolidays(entries: unknown): boolean {
	return holidays.safeParse(JSON.stringify(entries)).success;
}

test('PAYROLL_HOLIDAYS accepts sorted, unique, well-formed dates', () => {
	expect(
		parsesHolidays([
			{ date: '2026-01-01', label: 'Año Nuevo' },
			{ date: '2026-01-12', label: 'Reyes Magos' }
		])
	).toBe(true);
	expect(parsesHolidays([])).toBe(true);
});

test('PAYROLL_HOLIDAYS rejects a malformed date', () => {
	expect(parsesHolidays([{ date: '2026-1-01', label: 'Año Nuevo' }])).toBe(false);
	expect(parsesHolidays([{ date: '2026-02-30', label: 'No existe' }])).toBe(false);
});

test('PAYROLL_HOLIDAYS rejects a duplicate date', () => {
	expect(
		parsesHolidays([
			{ date: '2026-01-01', label: 'Año Nuevo' },
			{ date: '2026-01-01', label: 'Año Nuevo' }
		])
	).toBe(false);
});

test('PAYROLL_HOLIDAYS rejects entries out of date order', () => {
	expect(
		parsesHolidays([
			{ date: '2026-01-12', label: 'Reyes Magos' },
			{ date: '2026-01-01', label: 'Año Nuevo' }
		])
	).toBe(false);
});

test('PAYROLL_HOLIDAYS rejects text that is not JSON', () => {
	expect(holidays.safeParse('not json').success).toBe(false);
});

test('numeric settings parse the stored text into integers', () => {
	expect(SETTING_SCHEMAS.PAYROLL_OVERTIME_DAY_FACTOR.parse('125')).toBe(125);
	expect(SETTING_SCHEMAS.PAYROLL_HOLIDAY_SURCHARGE_FACTOR.parse('190')).toBe(190);
	expect(SETTING_SCHEMAS.PAYROLL_HOLIDAY_NIGHT_SURCHARGE_FACTOR.safeParse('2.25').success).toBe(
		false
	);
	expect(SETTING_SCHEMAS.PAYROLL_MINIMUM_WAGE.safeParse('1.5').success).toBe(false);
	expect(SETTING_SCHEMAS.PAYROLL_NIGHT_START.safeParse('19:00').success).toBe(true);
	expect(SETTING_SCHEMAS.PAYROLL_NIGHT_START.safeParse('25:00').success).toBe(false);
});

test('HELP_FAQ takes a non-empty text of at most 50,000 characters', () => {
	const help = SETTING_SCHEMAS.HELP_FAQ;
	expect(help.safeParse('').success).toBe(false);
	expect(help.safeParse('   ').success).toBe(false);
	expect(help.safeParse('a'.repeat(50_000)).success).toBe(true);
	expect(help.safeParse('a'.repeat(50_001)).success).toBe(false);
});

test('COMPANY_WHATSAPP takes a phone, stored normalized, and refuses an empty value', () => {
	const whatsapp = SETTING_SCHEMAS.COMPANY_WHATSAPP;
	expect(whatsapp.safeParse('').success).toBe(false);
	expect(whatsapp.parse('310 555 0142')).toBe('573105550142');
	expect(whatsapp.safeParse('123').success).toBe(false);
});

test('QUOTES_VALIDITY_DAYS takes a whole number of days from 1 to 365', () => {
	const days = SETTING_SCHEMAS.QUOTES_VALIDITY_DAYS;
	expect(['1', '365'].map((value) => days.safeParse(value).success)).toEqual([true, true]);
	expect(['0', '366', '7.5'].map((value) => days.safeParse(value).success)).toEqual([
		false,
		false,
		false
	]);
});

test("each setting's required flag matches what its schema does with an empty value", () => {
	for (const key of Object.keys(SETTINGS) as SettingKey[]) {
		expect(SETTINGS[key].required, key).toBe(!SETTING_SCHEMAS[key].safeParse('').success);
	}
});
