import { error } from '@sveltejs/kit';
import { POLICIES } from '$lib/roles';
import { requireRole } from '$lib/server/actor';
import { getDb } from '$lib/server/platform';
import { getCashStatement, getPersonWithTab } from '$lib/server/services/cash-handovers';
import type { PageServerLoad } from './$types';

// One person's envelope, the same for every role: a non-manager reads only their own. It opens on
// their latest entrega given or cuadre; earlier ones are the report's.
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
