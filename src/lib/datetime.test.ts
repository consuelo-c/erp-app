import { afterEach, expect, test, vi } from 'vitest';
import { DEVICE_ZONES, inZone } from '#lib/test-zone.ts';
import {
	addDays,
	formatInstantTime,
	formatPeriod,
	getMonthRange,
	formatCivilDate,
	formatClockTime,
	formatInstant,
	formatInstantDate,
	formatLongDay,
	formatShortClockTime,
	formatShortDay,
	formatSpelledDate,
	formatWeekday,
	formatWeekRange,
	getInstantDate,
	getTodaysDate,
	getWeekStart
} from './datetime';
import { typedClockTime } from './server/clock-time-schema';

const BOGOTA_10PM = new Date('2026-08-15T03:00:00Z');

afterEach(() => {
	vi.useRealTimers();
});

test("getTodaysDate returns Bogotá's day when UTC is already on the next one", () => {
	vi.useFakeTimers();
	vi.setSystemTime(BOGOTA_10PM);
	expect(getTodaysDate()).toBe('2026-08-14');
});

test('getTodaysDate rolls over at midnight in Bogotá', () => {
	vi.useFakeTimers();
	vi.setSystemTime(new Date('2026-08-15T05:00:00Z'));
	expect(getTodaysDate()).toBe('2026-08-15');
});

test('formatInstant shows the instant in Bogotá time', () => {
	expect(formatInstant(BOGOTA_10PM.getTime() / 1000)).toBe('14 de agosto de 2026, 10:00 p.m.');
});

test("formatInstantDate gives Bogotá's date when UTC is already on the next day", () => {
	expect(formatInstantDate(BOGOTA_10PM.getTime() / 1000)).toBe('14 de agosto de 2026');
});

test('formatInstant writes midnight and noon as 12', () => {
	expect(formatInstant(Date.parse('2026-01-01T05:05:00Z') / 1000)).toBe(
		'1 de enero de 2026, 12:05 a.m.'
	);
	expect(formatInstant(Date.parse('2026-01-01T17:00:00Z') / 1000)).toBe(
		'1 de enero de 2026, 12:00 p.m.'
	);
});

test('formatCivilDate writes the day, the short month and the year', () => {
	expect(formatCivilDate('2025-02-03')).toBe('3 feb 2025');
	expect(formatCivilDate('2024-12-31')).toBe('31 dic 2024');
});

test('formatClockTime writes a stored punch the way people read it', () => {
	expect(formatClockTime('07:02')).toBe('7:02 a.m.');
	expect(formatClockTime('12:01')).toBe('12:01 p.m.');
	expect(formatClockTime('00:30')).toBe('12:30 a.m.');
});

test('addDays crosses months and years', () => {
	expect(addDays('2026-07-31', 1)).toBe('2026-08-01');
	expect(addDays('2026-01-01', -1)).toBe('2025-12-31');
});

test('getWeekStart is the Monday, Sunday included in the week before it', () => {
	expect(getWeekStart('2026-07-31')).toBe('2026-07-27');
	expect(getWeekStart('2026-08-02')).toBe('2026-07-27');
	expect(getWeekStart('2026-07-27')).toBe('2026-07-27');
});

test('day and week labels', () => {
	expect(formatShortDay('2026-07-27')).toBe('Lun 27 jul');
	expect(formatLongDay('2026-07-31')).toBe('Vie 31 jul 2026');
	expect(formatWeekRange('2026-07-27')).toBe('27 jul – 2 ago');
});

test('short labels for the team week', () => {
	expect(formatWeekday('2026-07-27')).toBe('Lun 27');
	expect(formatShortClockTime('14:00')).toBe('2:00');
	expect(formatShortClockTime('07:02')).toBe('7:02');
});

test('getMonthRange spans the whole month, February and December included', () => {
	expect(getMonthRange('2026-10-17')).toEqual({ start: '2026-10-01', end: '2026-10-31' });
	expect(getMonthRange('2028-02-10')).toEqual({ start: '2028-02-01', end: '2028-02-29' });
	expect(getMonthRange('2026-12-31')).toEqual({ start: '2026-12-01', end: '2026-12-31' });
});

test('formatPeriod names the month once when the period stays in it', () => {
	expect(formatPeriod('2026-10-01', '2026-10-31')).toBe('1 – 31 oct 2026');
	expect(formatPeriod('2026-09-28', '2026-10-03')).toBe('28 sep – 3 oct 2026');
	expect(formatPeriod('2026-12-28', '2027-01-03')).toBe('28 dic 2026 – 3 ene 2027');
});

test("formatInstantTime gives an instant's time in Bogotá", () => {
	expect(formatInstantTime(Date.UTC(2026, 9, 14, 20, 30) / 1000)).toBe('3:30 p.m.');
	expect(formatInstantTime(Date.UTC(2026, 9, 15, 4, 5) / 1000)).toBe('11:05 p.m.');
});

test('an optional typed time: HH:MM, null when the hour is blank, the text when it is not a time', () => {
	expect(typedClockTime({ hour: '2', minute: '', period: 'pm' })).toBe('14:00');
	expect(typedClockTime({ hour: '9', minute: '30', period: 'am' })).toBe('09:30');
	expect(typedClockTime({ hour: '12', minute: '05', period: 'am' })).toBe('00:05');
	expect(typedClockTime({ hour: ' ', minute: '', period: '' })).toBeNull();
	expect(typedClockTime({ hour: ' ', minute: '15', period: 'pm' })).toBe(':15');
	expect(typedClockTime({ hour: '', minute: '', period: 'am' })).toBe(':');
	expect(typedClockTime({ hour: '13', minute: '00', period: 'pm' })).toBe('13:00');
	expect(typedClockTime({ hour: '2', minute: '75', period: 'pm' })).toBe('2:75');
});

test("getInstantDate gives an instant's Bogotá day: 11:30 p.m. on the 1st is the 2nd in UTC", () => {
	expect(getInstantDate(Date.UTC(2026, 11, 2, 4, 30) / 1000)).toBe('2026-12-01');
	expect(getInstantDate(Date.UTC(2026, 11, 2, 5, 0) / 1000)).toBe('2026-12-02');
});

test('a civil date spelled out, as the cuenta de cobro prints it', () => {
	expect(formatSpelledDate('2026-10-03')).toBe('3 de octubre de 2026');
});

async function importUnderZone(zone: string) {
	return inZone(zone, async () => {
		vi.resetModules();
		return import('./datetime');
	});
}

test.each(DEVICE_ZONES)(
	"today and an instant are Bogotá's whatever the device's zone (%s)",
	async (zone) => {
		const datetime = await importUnderZone(zone);
		vi.useFakeTimers();
		vi.setSystemTime(BOGOTA_10PM);
		await inZone(zone, () => {
			expect(datetime.getTodaysDate()).toBe('2026-08-14');
			expect(datetime.formatInstant(BOGOTA_10PM.getTime() / 1000)).toBe(
				'14 de agosto de 2026, 10:00 p.m.'
			);
		});
	}
);

test.each(DEVICE_ZONES)('civil-date arithmetic ignores the device zone (%s)', async (zone) => {
	const datetime = await importUnderZone(zone);
	await inZone(zone, () => {
		expect(datetime.addDays('2026-07-31', 1)).toBe('2026-08-01');
		expect(datetime.addDays('2026-01-01', -1)).toBe('2025-12-31');
		expect(datetime.getWeekStart('2026-08-02')).toBe('2026-07-27');
		expect(datetime.formatShortDay('2026-07-27')).toBe('Lun 27 jul');
	});
});
