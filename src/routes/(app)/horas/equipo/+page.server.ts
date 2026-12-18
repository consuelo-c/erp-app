import { getTodaysDate } from '#lib/datetime.ts';
import { POLICIES } from '#lib/roles.ts';
import { requireRole } from '#lib/server/actor.ts';
import { getDb } from '#lib/server/platform.ts';
import { getTeamWeek } from '#lib/server/services/timesheets.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, platform, url }) => {
	requireRole(locals.user, POLICIES.everyonesHours);
	const db = getDb(platform);
	const week = url.searchParams.get('semana');
	return {
		today: getTodaysDate(),
		...(await getTeamWeek(db, { week }, locals.user))
	};
};
