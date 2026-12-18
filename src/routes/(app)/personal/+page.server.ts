import { POLICIES } from '#lib/roles.ts';
import { requireRole } from '#lib/server/actor.ts';
import { getDb } from '#lib/server/platform.ts';
import { listEmployees } from '#lib/server/services/employees.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, platform }) => {
	requireRole(locals.user, POLICIES.employees);
	const db = getDb(platform);
	return { employees: await listEmployees(db, locals.user) };
};
