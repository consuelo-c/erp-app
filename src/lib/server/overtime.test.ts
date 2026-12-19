import { expect, test } from 'vitest';
import { DEVICE_ZONES, inZone } from '#lib/test-zone.ts';
import { deriveOvertime, type DayPunches, type OvertimeParameters } from './overtime';

const parameters: OvertimeParameters = {
	PAYROLL_ORDINARY_HOURS_PER_DAY: 7,
	PAYROLL_NIGHT_START: '19:00',
	PAYROLL_NIGHT_END: '06:00'
};

const SATURDAY = '2026-08-01';
const SUNDAY = '2026-08-02';
const TUESDAY = '2026-07-28';
const HOLIDAY = '2026-08-07';

const zero = {
	nightSurcharge: 0,
	daytimeHolidaySurcharge: 0,
	nightHolidaySurcharge: 0,
	daytimeOvertime: 0,
	nightOvertime: 0,
	daytimeHolidayOvertime: 0,
	nightHolidayOvertime: 0
};

function day(workDate: string, punches: Partial<DayPunches>): DayPunches {
	return {
		workDate,
		morningIn: null,
		morningOut: null,
		afternoonIn: null,
		afternoonOut: null,
		...punches
	};
}

const saturdayAfternoon = day(SATURDAY, { afternoonIn: '14:00', afternoonOut: '22:00' });

test('Saturday 14:00–22:00: 2h night surcharge and 1h night overtime', () => {
	expect(deriveOvertime(saturdayAfternoon, false, parameters)).toEqual({
		...zero,
		nightSurcharge: 120,
		nightOvertime: 60
	});
});

test('Tuesday 08:00–12:00 and 14:00–17:00: all ordinary daytime', () => {
	const punches = {
		morningIn: '08:00',
		morningOut: '12:00',
		afternoonIn: '14:00',
		afternoonOut: '17:00'
	};
	expect(deriveOvertime(day(TUESDAY, punches), false, parameters)).toEqual(zero);
});

test('Tuesday 08:00–12:00 and 14:00–19:00: 2h daytime overtime', () => {
	const punches = {
		morningIn: '08:00',
		morningOut: '12:00',
		afternoonIn: '14:00',
		afternoonOut: '19:00'
	};
	expect(deriveOvertime(day(TUESDAY, punches), false, parameters)).toEqual({
		...zero,
		daytimeOvertime: 120
	});
});

test('Sunday 08:00–17:00: 7h recargo festivo and 2h daytime holiday overtime', () => {
	const sunday = day(SUNDAY, { morningIn: '08:00', morningOut: '17:00' });
	expect(deriveOvertime(sunday, false, parameters)).toEqual({
		...zero,
		daytimeHolidaySurcharge: 420,
		daytimeHolidayOvertime: 120
	});
});

test('Sunday 09:00–15:00: all 6h within the jornada are recargo festivo', () => {
	const sunday = day(SUNDAY, { morningIn: '09:00', morningOut: '15:00' });
	expect(deriveOvertime(sunday, false, parameters)).toEqual({
		...zero,
		daytimeHolidaySurcharge: 360
	});
});

test('holiday 18:00–23:00: recargo festivo split by the night window, 1h by day and 4h at night', () => {
	const holiday = day(HOLIDAY, { afternoonIn: '18:00', afternoonOut: '23:00' });
	expect(deriveOvertime(holiday, true, parameters)).toEqual({
		...zero,
		daytimeHolidaySurcharge: 60,
		nightHolidaySurcharge: 240
	});
});

test('holiday 12:00–22:00: the jornada is the first 7h, the last 3h holiday overtime', () => {
	const holiday = day(HOLIDAY, { afternoonIn: '12:00', afternoonOut: '22:00' });
	expect(deriveOvertime(holiday, true, parameters)).toEqual({
		...zero,
		daytimeHolidaySurcharge: 420,
		nightHolidayOvertime: 180
	});
});

test('a day with no punches is zero', () => {
	expect(deriveOvertime(day(TUESDAY, {}), false, parameters)).toEqual(zero);
});

test('a clock-in with no clock-out is zero, never negative', () => {
	const unfinished = day(SATURDAY, { afternoonIn: '14:00' });
	expect(deriveOvertime(unfinished, false, parameters)).toEqual(zero);
});

test('the night cutoff comes from the parameters: at 20:00 the result changes', () => {
	const laterNight = { ...parameters, PAYROLL_NIGHT_START: '20:00' };
	expect(deriveOvertime(saturdayAfternoon, false, laterNight)).toEqual({
		...zero,
		nightSurcharge: 60,
		nightOvertime: 60
	});
});

test('the ordinary hours come from the parameters', () => {
	const shorterDay = { ...parameters, PAYROLL_ORDINARY_HOURS_PER_DAY: 6 };
	expect(deriveOvertime(saturdayAfternoon, false, shorterDay)).toEqual({
		...zero,
		nightSurcharge: 60,
		nightOvertime: 120
	});
});

test.each(DEVICE_ZONES)(
	'a Sunday is a Sunday and a Saturday a Saturday in any server zone (%s)',
	async (zone) => {
		const sunday = day(SUNDAY, { morningIn: '09:00', morningOut: '15:00' });
		const saturday = day(SATURDAY, { morningIn: '09:00', morningOut: '15:00' });
		await inZone(zone, () => {
			expect(deriveOvertime(sunday, false, parameters).daytimeHolidaySurcharge).toBe(360);
			expect(deriveOvertime(saturday, false, parameters).daytimeHolidaySurcharge).toBe(0);
		});
	}
);
