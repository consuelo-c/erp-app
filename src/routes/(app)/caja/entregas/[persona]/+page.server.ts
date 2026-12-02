import { error } from '@sveltejs/kit';
import { POLICIES } from '$lib/roles';
import { requireRole } from '$lib/server/actor';
import { getDb } from '$lib/server/platform';
import { getCashStatement, listPeopleWithTab } from '$lib/server/services/cash-handovers';
import type { PageServerLoad } from './$types';

// One person's tab, as the manager reads it from the entregas summary. The range lives in the URL,
// `?desde=` and `?hasta=`, today by default.
export const load: PageServerLoad = async ({ locals, params, platform, url }) => {
	requireRole(locals.user, POLICIES.managesCash);
	const db = getDb(platform);
	const people = await listPeopleWithTab(db, locals.user);
	const person = people.find(({ employeeId }) => String(employeeId) === params.persona);
	const input = {
		employee_id: params.persona,
		from: url.searchParams.get('desde'),
		to: url.searchParams.get('hasta')
	};
	const statement = undefined === person ? null : await getCashStatement(db, input, locals.user);
	if (undefined === person || null === statement) {
		error(404, 'Esa persona no tiene efectivo por entregar');
	}
	return { person, statement };
};
