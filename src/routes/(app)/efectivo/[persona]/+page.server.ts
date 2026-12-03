import { error } from '@sveltejs/kit';
import { POLICIES } from '$lib/roles';
import { requireRole } from '$lib/server/actor';
import { getDb } from '$lib/server/platform';
import {
	getCashStatement,
	getPersonWithTab,
	getStatementOpeningRange
} from '$lib/server/services/cash-handovers';
import { getRecordHref } from '../record-href';
import type { PageServerLoad } from './$types';

// One person's tab, the same for every role: a non-manager reads only their own. The range lives in
// the URL, `?desde=` and `?hasta=`; a missing end is the opening range's: since the person last held
// nothing.
export const load: PageServerLoad = async ({ locals, params, platform, url }) => {
	requireRole(locals.user, POLICIES.readsCashTab);
	const db = getDb(platform);
	const [person, opening] = await Promise.all([
		getPersonWithTab(db, params.persona, locals.user),
		getStatementOpeningRange(db, { employee_id: params.persona }, locals.user)
	]);
	const input = {
		employee_id: params.persona,
		from: url.searchParams.get('desde') || opening?.from,
		to: url.searchParams.get('hasta') || opening?.to
	};
	const statement = null === person ? null : await getCashStatement(db, input, locals.user);
	if (null === person || null === statement) {
		error(404, 'Esa persona no tiene efectivo por entregar');
	}
	return { person, statement, recordHref: getRecordHref(locals.user, person.employeeId) };
};
