// Overtime derivation: what a day's punches pay beyond ordinary daytime hours. Pure, no database:
// the caller passes the punches, whether the date is a holiday, and the settings values.

import type { HourConcept } from '$lib/payroll';

const MINUTES_PER_HOUR = 60;
const SUNDAY = 0;

/** A day's punches, `HH:MM` or null, as stored in `timesheets`. */
export type DayPunches = {
	workDate: string;
	morningIn: string | null;
	morningOut: string | null;
	afternoonIn: string | null;
	afternoonOut: string | null;
};

/** The settings the derivation reads, keyed by setting, already parsed by `SETTINGS`. */
export type OvertimeParameters = {
	PAYROLL_ORDINARY_HOURS_PER_DAY: number;
	PAYROLL_NIGHT_START: string;
	PAYROLL_NIGHT_END: string;
};

/** The seven receipt rows, in whole minutes so the payroll multiplies exact quantities. */
export type OvertimeMinutes = {
	nightSurcharge: number;
	daytimeHolidaySurcharge: number;
	nightHolidaySurcharge: number;
	daytimeOvertime: number;
	nightOvertime: number;
	daytimeHolidayOvertime: number;
	nightHolidayOvertime: number;
};

/** The settlement's hours rows, in its order, each with the derivation's row it comes from. */
export const HOUR_ROW_SOURCES: readonly (readonly [HourConcept, keyof OvertimeMinutes])[] = [
	['NIGHT_SURCHARGE', 'nightSurcharge'],
	['HOLIDAY_SURCHARGE', 'daytimeHolidaySurcharge'],
	['HOLIDAY_NIGHT_SURCHARGE', 'nightHolidaySurcharge'],
	['OVERTIME_DAY', 'daytimeOvertime'],
	['OVERTIME_NIGHT', 'nightOvertime'],
	['HOLIDAY_OVERTIME_DAY', 'daytimeHolidayOvertime'],
	['HOLIDAY_OVERTIME_NIGHT', 'nightHolidayOvertime']
];

type MinuteKind = { isNight: boolean; isOvertime: boolean; isHolidayRate: boolean };

function toMinutes(clockTime: string): number {
	const [hours, minutes] = clockTime.split(':').map(Number);
	return hours * MINUTES_PER_HOUR + minutes;
}

/** Each minute of a block as minutes since midnight; none unless both punches exist and run forward. */
function listBlockMinutes(clockIn: string | null, clockOut: string | null): number[] {
	if (null === clockIn || null === clockOut) {
		return [];
	}
	const start = toMinutes(clockIn);
	const length = Math.max(0, toMinutes(clockOut) - start);
	return Array.from({ length }, (_, offset) => start + offset);
}

function listDayMinutes(day: Omit<DayPunches, 'workDate'>): number[] {
	return [
		...listBlockMinutes(day.morningIn, day.morningOut),
		...listBlockMinutes(day.afternoonIn, day.afternoonOut)
	];
}

/** The minutes a day's complete blocks cover: a clock-in with no clock-out counts nothing yet. */
export function countWorkedMinutes(day: Omit<DayPunches, 'workDate'>): number {
	return listDayMinutes(day).length;
}

// Split, never parsed in a zone: a civil date's weekday is the same everywhere in UTC.
function isSunday(workDate: string): boolean {
	const [year, month, day] = workDate.split('-').map(Number);
	return SUNDAY === new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

// The night runs across midnight (19:00 → 06:00), so the window wraps when it starts after it ends.
function isNightMinute(minute: number, nightStart: number, nightEnd: number): boolean {
	if (nightStart > nightEnd) {
		return minute >= nightStart || minute < nightEnd;
	}
	return minute >= nightStart && minute < nightEnd;
}

// Each minute's row by its kind: [weekday, Sunday or holiday] × [jornada, overtime] × [day, night].
// Null is an ordinary weekday daytime minute, which pays in days worked.
const ROWS: Record<string, keyof OvertimeMinutes | null> = {
	'weekday jornada day': null,
	'weekday jornada night': 'nightSurcharge',
	'weekday overtime day': 'daytimeOvertime',
	'weekday overtime night': 'nightOvertime',
	'holiday jornada day': 'daytimeHolidaySurcharge',
	'holiday jornada night': 'nightHolidaySurcharge',
	'holiday overtime day': 'daytimeHolidayOvertime',
	'holiday overtime night': 'nightHolidayOvertime'
};

/** The row a minute pays in, or null for an ordinary daytime minute, which pays in days worked. */
function classifyMinute(kind: MinuteKind): keyof OvertimeMinutes | null {
	const rate = kind.isHolidayRate ? 'holiday' : 'weekday';
	const hours = kind.isOvertime ? 'overtime' : 'jornada';
	return ROWS[`${rate} ${hours} ${kind.isNight ? 'night' : 'day'}`];
}

/**
 * Overtime is counted from the end of the day: the minutes past the ordinary hours are the last
 * ones. On a Sunday or holiday the same cutoff applies: the jornada's minutes are recargo festivo,
 * the ones past it holiday overtime.
 */
export function deriveOvertime(
	day: DayPunches,
	isHoliday: boolean,
	parameters: OvertimeParameters
): OvertimeMinutes {
	const minutes = listDayMinutes(day);
	const nightStart = toMinutes(parameters.PAYROLL_NIGHT_START);
	const nightEnd = toMinutes(parameters.PAYROLL_NIGHT_END);
	const isHolidayRate = isHoliday || isSunday(day.workDate);
	const ordinaryMinutes = parameters.PAYROLL_ORDINARY_HOURS_PER_DAY * MINUTES_PER_HOUR;
	const result: OvertimeMinutes = {
		nightSurcharge: 0,
		daytimeHolidaySurcharge: 0,
		nightHolidaySurcharge: 0,
		daytimeOvertime: 0,
		nightOvertime: 0,
		daytimeHolidayOvertime: 0,
		nightHolidayOvertime: 0
	};
	minutes.forEach((minute, index) => {
		const isNight = isNightMinute(minute, nightStart, nightEnd);
		const row = classifyMinute({ isNight, isOvertime: index >= ordinaryMinutes, isHolidayRate });
		if (null !== row) {
			result[row] += 1;
		}
	});
	return result;
}
