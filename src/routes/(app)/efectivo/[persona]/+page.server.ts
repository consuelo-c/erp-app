import { error } from '@sveltejs/kit';
import { POLICIES } from '#lib/roles.ts';
import { requireRole } from '#lib/server/actor.ts';
import { getDb } from '#lib/server/platform.ts';
import { getCashStatement, getPersonWithTab } from '#lib/server/services/cash-handovers.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params, platform }) => {
	requireRole(locals.user, POLICIES.readsCashTab);
	const db = getDb(platform);
	const [person, statement] = await Promise.all([
		getPersonWithTab(db, params.persona, locals.user),
		getCashStatement(db, { employee_id: params.persona }, locals.user)
	]);
	if (null === person || null === statement) {
		error(404, 'Esa persona no tiene efectivo por entregar');
	}
	return { person, statement };
};
