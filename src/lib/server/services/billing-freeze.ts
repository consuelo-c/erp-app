import { accountingMessage, getLastOpenDay, isInAccounting } from '#lib/receivable-freeze.ts';
import { messageRefusal, type Refusal } from '../result';
import { readSettings } from './settings';

export type Freeze = { lastOpenDay: string; isInAccounting: boolean };

export async function readFreezeDay(db: D1Database): Promise<number> {
	const { RECEIVABLES_FREEZE_DAY: freezeDay } = await readSettings(db, ['RECEIVABLES_FREEZE_DAY']);
	return freezeDay;
}

export async function readFreeze(db: D1Database, serviceDate: string): Promise<Freeze> {
	return computeFreeze(serviceDate, await readFreezeDay(db));
}

export function computeFreeze(serviceDate: string, freezeDay: number): Freeze {
	const lastOpenDay = getLastOpenDay(serviceDate, freezeDay);
	return { lastOpenDay, isInAccounting: isInAccounting(lastOpenDay) };
}

export function accountingRefusal(receivableId: number, fields: string[] = []): Refusal {
	const message = accountingMessage(receivableId);
	return {
		...messageRefusal(message),
		errors: Object.fromEntries(fields.map((field) => [field, message]))
	};
}
