import { formatLongDay } from './datetime.ts';

export type Holiday = { date: string; label: string };

const formatDay = (date: string) => formatLongDay(date).toLowerCase();
const byDate = (first: Holiday, second: Holiday) => first.date.localeCompare(second.date);

export function removeHoliday(holidays: Holiday[], date: string): Holiday[] {
	return holidays.filter((holiday) => date !== holiday.date);
}

export function correctHoliday(
	holidays: Holiday[],
	originalDate: string,
	corrected: Holiday
): Holiday[] {
	return holidays
		.map((holiday) => (originalDate === holiday.date ? corrected : holiday))
		.sort(byDate);
}

/**
 * Checks a date for the list. `firstOpenDate` is the first day outside a paid payroll
 * (null when none is closed); `correctingDate` is the date of the holiday being corrected.
 */
export function checkHolidayDate(
	date: string,
	holidays: Holiday[],
	{ firstOpenDate, correctingDate }: { firstOpenDate: string | null; correctingDate?: string }
): string | undefined {
	if ('' === date) {
		return 'Escoge la fecha del festivo.';
	}
	if (null !== firstOpenDate && date < firstOpenDate) {
		return `El ${formatDay(date)} está en una nómina pagada.`;
	}
	const repeated = holidays.find(
		(holiday) => date === holiday.date && correctingDate !== holiday.date
	);
	if (undefined !== repeated) {
		return `Esta fecha ya está en la lista: ${formatDay(repeated.date)} · ${repeated.label}.`;
	}
	return undefined;
}
