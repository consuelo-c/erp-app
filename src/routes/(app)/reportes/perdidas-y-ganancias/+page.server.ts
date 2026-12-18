import { POLICIES } from '#lib/roles.ts';
import { requireRole } from '#lib/server/actor.ts';
import { getDb } from '#lib/server/platform.ts';
import { getProfitAndLoss } from '#lib/server/services/reports.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, platform, url }) => {
	requireRole(locals.user, POLICIES.reports);
	const db = getDb(platform);
	const input = { from: url.searchParams.get('desde'), to: url.searchParams.get('hasta') };
	return { report: await getProfitAndLoss(db, input, locals.user) };
};
