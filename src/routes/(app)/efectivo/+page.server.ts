import { POLICIES } from '#lib/roles.ts';
import { requireRole } from '#lib/server/actor.ts';
import type { PageServerLoad } from './$types';

// PROTOTYPE: the listing reads in-file mock rows; only the auth guard is real.
export const load: PageServerLoad = async ({ locals }) => {
	requireRole(locals.user, POLICIES.readsCashTab);
	return {};
};
