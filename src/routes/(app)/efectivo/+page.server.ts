import { POLICIES } from '#lib/roles.ts';
import { hasAnyRole, requireRole } from '#lib/server/actor.ts';
import { getDb } from '#lib/server/platform.ts';
import { listHoldingPeople } from '#lib/server/services/cash-handovers.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
	requireRole(locals.user, POLICIES.readsCashTab);
	return {
		holding: await listHoldingPeople(getDb(), locals.user),
		canCount: hasAnyRole(locals.user, POLICIES.countsCash)
	};
};
