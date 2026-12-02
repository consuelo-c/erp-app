import { error } from '@sveltejs/kit';
import { POLICIES } from '$lib/roles';
import { requireRole } from '$lib/server/actor';
import { getDb } from '$lib/server/platform';
import {
	getCashStatement,
	getPersonWithTab,
	getStatementOpeningRange
} from '$lib/server/services/cash-handovers';
import type { PageServerLoad } from './$types';

// One person's tab, as the manager reads it from who holds what. The range lives in the URL,
// `?desde=` and `?hasta=`; a missing end is the opening range's: since the person last held nothing.
export const load: PageServerLoad = async ({ locals, params, platform, url }) => {
	requireRole(locals.user, POLICIES.managesCash);
	const db = getDb(platform);
	const person = await getPersonWithTab(db, params.persona, locals.user);
	if (null === person) {
		error(404, 'Esa persona no tiene efectivo por entregar');
	}
	const opening = await getStatementOpeningRange(db, person.employeeId, locals.user);
	const input = {
		employee_id: params.persona,
		from: url.searchParams.get('desde') || opening.from,
		to: url.searchParams.get('hasta') || opening.to
	};
	const statement = await getCashStatement(db, input, locals.user);
	if (null === statement) {
		error(404, 'Esa persona no tiene efectivo por entregar');
	}
	return { person, statement };
};
