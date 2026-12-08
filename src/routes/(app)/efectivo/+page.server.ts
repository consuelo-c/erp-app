import { POLICIES } from '$lib/roles';
import { requireRole } from '$lib/server/actor';
import { getDb } from '$lib/server/platform';
import { listHoldingPeople } from '$lib/server/services/cash-handovers';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, platform }) => {
	requireRole(locals.user, POLICIES.readsCashTab);
	return { holding: await listHoldingPeople(getDb(platform), locals.user) };
};
