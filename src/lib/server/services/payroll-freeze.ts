import { addDays } from '#lib/datetime.ts';
import { getExtraHoursRange } from '#lib/payroll.ts';

export type PaidPeriod = { start: string; end: string };

export async function findOwnPaidPeriods(
	db: D1Database,
	employeeId: number,
	dates: string[]
): Promise<PaidPeriod[]> {
	const { results } = await db
		.prepare(
			`select period_start as start, period_end as end from payroll_runs
			where employee_id = ? and status = 'PAID' and period_start between ? and ?`
		)
		.bind(employeeId, addDays(dates[0], -4), addDays(dates.at(-1)!, 2))
		.all<PaidPeriod>();
	return results;
}

export function findPaidPeriod(periods: PaidPeriod[], workDate: string): PaidPeriod | null {
	const covers = ({ start }: PaidPeriod) => {
		const range = getExtraHoursRange(start);
		return range.start <= workDate && workDate <= range.end;
	};
	return periods.find(covers) ?? null;
}

export async function findLatestPaidRunEnd(db: D1Database): Promise<string | null> {
	const row = await db
		.prepare(`select max(period_start) as periodStart from payroll_runs where status = 'PAID'`)
		.first<{ periodStart: string | null }>();
	return row?.periodStart ? getExtraHoursRange(row.periodStart).end : null;
}

export function isFrozen(date: string, freezeLine: string | null): boolean {
	return null !== freezeLine && date <= freezeLine;
}
