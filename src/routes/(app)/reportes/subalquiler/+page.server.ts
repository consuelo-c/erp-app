import { POLICIES } from '#lib/roles.ts';
import { requireRole } from '#lib/server/actor.ts';
import { getDb } from '#lib/server/platform.ts';
import { getSubLending } from '#lib/server/services/reports.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, platform, url }) => {
	requireRole(locals.user, POLICIES.subrental);
	const db = getDb(platform);
	const input = { from: url.searchParams.get('desde'), to: url.searchParams.get('hasta') };
	return { report: await getSubLending(db, input, locals.user) };
};
