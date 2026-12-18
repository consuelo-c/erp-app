import { POLICIES } from '#lib/roles.ts';
import { requireRole } from '#lib/server/actor.ts';
import { getDb } from '#lib/server/platform.ts';
import { listHoldingPeople } from '#lib/server/services/cash-handovers.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, platform }) => {
	requireRole(locals.user, POLICIES.readsCashTab);
	return { holding: await listHoldingPeople(getDb(platform), locals.user) };
};
