import { addDays, getTodaysDate } from './datetime';

export function getLastOpenDay(issueDate: string, freezeDay: number): string {
	const firstOfIssueMonth = `${issueDate.slice(0, 7)}-01`;
	const nextMonth = addDays(firstOfIssueMonth, 31).slice(0, 7);
	return `${nextMonth}-${String(freezeDay).padStart(2, '0')}`;
}

export function isInAccounting(lastOpenDay: string): boolean {
	return getTodaysDate() > lastOpenDay;
}

export function accountingMessage(receivableId: number): string {
	return `La cuenta de cobro Nº ${receivableId} ya está en contabilidad`;
}

export function accountantWarning(receivableId: number): string {
	return `${accountingMessage(receivableId)}: avísele al contador`;
}
