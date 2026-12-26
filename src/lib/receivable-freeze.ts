import { addDays, formatDayAndMonth, getTodaysDate } from './datetime';

export function getLastOpenDay(serviceDate: string, freezeDay: number): string {
	const firstOfServiceMonth = `${serviceDate.slice(0, 7)}-01`;
	const nextMonth = addDays(firstOfServiceMonth, 31).slice(0, 7);
	return `${nextMonth}-${String(freezeDay).padStart(2, '0')}`;
}

export function isInAccounting(lastOpenDay: string): boolean {
	return getTodaysDate() > lastOpenDay;
}

export function accountingMessage(receivableId: number): string {
	return `La cuenta de cobro Nº ${receivableId} ya está en contabilidad`;
}

export function accountingSince(lastOpenDay: string): string {
	return `En contabilidad desde el ${formatDayAndMonth(addDays(lastOpenDay, 1))}`;
}

export function accountantWarning(receivableId: number): string {
	return `${accountingMessage(receivableId)}: avísele al contador`;
}

export type AccountingPreview = { serviceDate: string; accountingFrom: string };

export function previewAccounting(
	eventDates: string[],
	freezeDay: number
): AccountingPreview | null {
	const serviceDate = [...eventDates].sort().at(-1);
	if (undefined === serviceDate) {
		return null;
	}
	return {
		serviceDate,
		accountingFrom: addDays(getLastOpenDay(serviceDate, freezeDay), 1)
	};
}
