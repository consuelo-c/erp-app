import { error, redirect } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import { getTodaysDate } from '#lib/datetime.ts';
import { POLICIES } from '#lib/roles.ts';
import { requireRole } from '#lib/server/actor.ts';
import { rememberEmployee } from '#lib/server/chosen-employee.ts';
import { getDb } from '#lib/server/platform.ts';
import { openWeek } from '#lib/server/services/payroll.ts';
import { settlementActions } from '../actions';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ cookies, locals, platform, url }) => {
	requireRole(locals.user, POLICIES.payroll);
	const db = getDb(platform);
	const input = {
		employeeId: url.searchParams.get('empleado'),
		preferredEmployeeId: rememberEmployee(url, cookies),
		week: url.searchParams.get('semana')
	};
	const week = await openWeek(db, input, locals.user);
	if (null === week) {
		error(404, 'Ese empleado no trabajó en este periodo');
	}
	if (null !== week.draft?.runId && undefined !== week.draft?.runId) {
		redirect(303, resolve('/(app)/nomina/[id]', { id: String(week.draft.runId) }));
	}
	return { today: getTodaysDate(), week };
};

export const actions: Actions = settlementActions;
