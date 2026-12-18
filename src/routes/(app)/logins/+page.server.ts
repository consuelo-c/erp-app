import { POLICIES } from '#lib/roles.ts';
import { requireRole } from '#lib/server/actor.ts';
import { getDb } from '#lib/server/platform.ts';
import { listLogins } from '#lib/server/services/logins.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
	requireRole(locals.user, POLICIES.logins);
	const db = getDb();
	return { logins: await listLogins(db, locals.user) };
};
