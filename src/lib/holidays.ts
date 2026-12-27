import { formatLongDay } from './datetime.ts';

export type Holiday = { date: string; label: string };

export const formatHolidayDay = (date: string) => formatLongDay(date).toLowerCase();
const byDate = (first: Holiday, second: Holiday) => first.date.localeCompare(second.date);

export function addHoliday(holidays: Holiday[], added: Holiday): Holiday[] {
	return [...holidays, added].sort(byDate);
}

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

export function checkHolidayDate(
	date: string,
	holidays: Holiday[],
	{ firstOpenDate, correctingDate }: { firstOpenDate?: string; correctingDate?: string }
): string | undefined {
	if ('' === date) {
		return 'Escoge la fecha del festivo.';
	}
	if (undefined !== firstOpenDate && date < firstOpenDate) {
		return `El ${formatHolidayDay(date)} está en una nómina pagada.`;
	}
	const repeated = holidays.find(
		(holiday) => date === holiday.date && correctingDate !== holiday.date
	);
	if (undefined !== repeated) {
		return `Esta fecha ya está en la lista: ${formatHolidayDay(repeated.date)} · ${repeated.label}.`;
	}
	return undefined;
}
