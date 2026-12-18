import { error, redirect } from '@sveltejs/kit';
import type { Cookies } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import { getTodaysDate } from '#lib/datetime.ts';
import { POLICIES } from '#lib/roles.ts';
import { requireRole } from '#lib/server/actor.ts';
import { rememberEmployee } from '#lib/server/chosen-employee.ts';
import { getDb } from '#lib/server/platform.ts';
import { openWeek } from '#lib/server/services/payroll.ts';

type Chosen = {
	cookies: Cookies;
	locals: App.Locals;
	employee: string | null;
	week: string | null;
};

export async function loadSettlement({ cookies, locals, employee, week }: Chosen) {
	requireRole(locals.user, POLICIES.payroll);
	const db = getDb();
	const input = {
		employeeId: employee,
		preferredEmployeeId: rememberEmployee(employee, cookies),
		week
	};
	const opened = await openWeek(db, input, locals.user);
	if (null === opened) {
		error(404, 'Ese empleado no trabajó en este periodo');
	}
	if (null !== opened.draft?.runId && undefined !== opened.draft?.runId) {
		redirect(303, resolve('/(app)/nomina/[id]', { id: String(opened.draft.runId) }));
	}
	return { today: getTodaysDate(), week: opened };
}
