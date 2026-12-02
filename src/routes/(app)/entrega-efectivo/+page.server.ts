import { POLICIES } from '$lib/roles';
import { requireRole } from '$lib/server/actor';
import { getDb } from '$lib/server/platform';
import { listHoldingPeople } from '$lib/server/services/cash-handovers';
import type { PageServerLoad } from './$types';

// Who holds what now: the daily job of collecting it. Past entregas are a report.
export const load: PageServerLoad = async ({ locals, platform }) => {
	requireRole(locals.user, POLICIES.managesCash);
	return { holding: await listHoldingPeople(getDb(platform), locals.user) };
};
