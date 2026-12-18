import { error } from '@sveltejs/kit';
import { getTodaysDate } from '#lib/datetime.ts';
import { POLICIES } from '#lib/roles.ts';
import { requireRole } from '#lib/server/actor.ts';
import { getDb } from '#lib/server/platform.ts';
import { getPayrollRun, openWeek } from '#lib/server/services/payroll.ts';
import { settlementActions } from '../actions.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params, url }) => {
	requireRole(locals.user, POLICIES.payroll);
	const db = getDb();
	const run = await getPayrollRun(db, params.id, locals.user);
	if (null === run) {
		error(404, 'Esa liquidación no existe');
	}
	const week = await openWeek(
		db,
		{ employeeId: run.employeeId, week: run.periodStart },
		locals.user
	);
	if (null === week) {
		error(404, 'Esa liquidación no existe');
	}
	const isPaymentRegistered =
		null !== week.draft?.payment &&
		String(week.draft?.payment.movementId) === url.searchParams.get('pago');
	return { today: getTodaysDate(), week, employeeId: String(run.employeeId), isPaymentRegistered };
};

export const actions: Actions = settlementActions;
