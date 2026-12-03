import { POLICIES } from '$lib/roles';
import { requireRole } from '$lib/server/actor';
import { getDb } from '$lib/server/platform';
import { listHoldingPeople } from '$lib/server/services/cash-handovers';
import { getRecordHref } from './record-href';
import type { PageServerLoad } from './$types';

// Who holds what now: the drawer sees everyone holding, anyone else their own row. Past entregas
// are a report.
export const load: PageServerLoad = async ({ locals, platform }) => {
	requireRole(locals.user, POLICIES.readsCashTab);
	return {
		holding: await listHoldingPeople(getDb(platform), locals.user),
		recordHref: getRecordHref(locals.user)
	};
};
