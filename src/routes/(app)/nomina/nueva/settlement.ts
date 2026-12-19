import { error, redirect } from '@sveltejs/kit';
import type { Cookies } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import { getTodaysDate } from '#lib/datetime.ts';
import { POLICIES } from '#lib/roles.ts';
import { requireRole } from '#lib/server/actor.ts';
import { rememberEmployee } from '#lib/server/chosen-employee.ts';
import { getDb } from '#lib/server/platform.ts';
import { listEmployees } from '#lib/server/services/employees.ts';
import { openWeek, type PayrollWeek } from '#lib/server/services/payroll.ts';

type SettlementChoice = {
	cookies: Cookies;
	locals: App.Locals;
	employee: string | null;
	week: string | null;
};

async function pageEmployeeId(
	opened: PayrollWeek,
	remembered: string | null,
	locals: App.Locals
): Promise<string> {
	const known = opened.draft?.employeeId ?? remembered;
	if (null !== known) {
		return String(known);
	}
	const [first] = await listEmployees(getDb(), locals.user);
	return String(first?.id ?? '');
}

export async function loadSettlement({ cookies, locals, employee, week }: SettlementChoice) {
	requireRole(locals.user, POLICIES.payroll);
	const db = getDb();
	const remembered = rememberEmployee(employee, cookies);
	const input = { employeeId: employee, preferredEmployeeId: remembered, week };
	const opened = await openWeek(db, input, locals.user);
	if (null === opened) {
		error(404, 'Ese empleado no trabajó en este periodo');
	}
	if (null !== opened.draft?.runId && undefined !== opened.draft?.runId) {
		redirect(303, resolve('/(app)/nomina/[id]', { id: String(opened.draft.runId) }));
	}
	const employeeId = await pageEmployeeId(opened, remembered, locals);
	return { today: getTodaysDate(), week: opened, employeeId };
}
