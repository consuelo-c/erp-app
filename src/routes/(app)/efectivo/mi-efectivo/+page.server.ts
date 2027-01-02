import { error } from '@sveltejs/kit';
import { POLICIES } from '#lib/roles.ts';
import { requireRole } from '#lib/server/actor.ts';
import { getDb } from '#lib/server/platform.ts';
import { getCashStatement } from '#lib/server/services/cash-handovers.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
	requireRole(locals.user, POLICIES.readsCashTab);
	const statement =
		null === locals.user.employeeId
			? null
			: await getCashStatement(getDb(), { employee_id: locals.user.employeeId }, locals.user);
	if (null === statement) {
		error(404, 'Usted es la caja: no tiene efectivo por entregar');
	}
	return { statement };
};
