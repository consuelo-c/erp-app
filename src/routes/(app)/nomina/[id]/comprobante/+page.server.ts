import { error } from '@sveltejs/kit';
import { POLICIES } from '$lib/roles';
import { requireRole } from '$lib/server/actor';
import { getDb } from '$lib/server/platform';
import { getPayrollRun, getReceipt } from '$lib/server/services/payroll';
import type { PageServerLoad } from './$types';

const MISSING = {
	employee: 'Ese empleado no trabajó en este periodo',
	payment: 'Esa liquidación todavía no está pagada'
};

export const load: PageServerLoad = async ({ locals, params, platform }) => {
	requireRole(locals.user, POLICIES.payroll);
	const db = getDb(platform);
	const run = await getPayrollRun(db, params.id, locals.user);
	if (null === run) {
		error(404, 'Esa liquidación no existe');
	}
	const receipt = await getReceipt(
		db,
		{ employeeId: run.employeeId, week: run.periodStart },
		locals.user
	);
	if ('missing' in receipt) {
		error(404, MISSING[receipt.missing]);
	}
	return { receipt };
};
