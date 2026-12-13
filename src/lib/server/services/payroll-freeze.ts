import { addDays } from '$lib/datetime';
import { getExtraHoursRange } from '$lib/payroll';

/**
 * What a PAID payroll run closes. Both freezes read `status = 'PAID'` only, so a run back in DRAFT
 * («Anular pago») lifts them.
 *
 * The two scopes differ on purpose: hours are one employee's own, so they lock under that
 * employee's PAID runs only; festivos change what everyone's run pays, so they lock for everyone
 * up to the latest PAID run's end. Admin's override stays in the callers.
 */
export type PaidPeriod = { start: string; end: string };

/** Hours scope: the employee's own PAID runs near `dates` (a sorted, non-empty range). */
export async function findPaidPeriods(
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

/** The own PAID run whose hours range covers `workDate`, if any. */
export function findPaidPeriod(periods: PaidPeriod[], workDate: string): PaidPeriod | null {
	const covers = ({ start }: PaidPeriod) => {
		const range = getExtraHoursRange(start);
		return range.start <= workDate && workDate <= range.end;
	};
	return periods.find(covers) ?? null;
}

/** Festivos scope: the last date closed for everyone, or null with no PAID run. */
export async function findFreezeLine(db: D1Database): Promise<string | null> {
	const row = await db
		.prepare(`select max(period_start) as periodStart from payroll_runs where status = 'PAID'`)
		.first<{ periodStart: string | null }>();
	return row?.periodStart ? getExtraHoursRange(row.periodStart).end : null;
}

export function isFrozen(date: string, freezeLine: string | null): boolean {
	return null !== freezeLine && date <= freezeLine;
}
