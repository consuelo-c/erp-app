import { getTodaysDate } from '#lib/datetime.ts';
import { POLICIES } from '#lib/roles.ts';
import { requireRole } from '#lib/server/actor.ts';
import { getDb } from '#lib/server/platform.ts';
import { getTeamWeek } from '#lib/server/services/timesheets.ts';

export async function loadTeamHours({ locals, week }: { locals: App.Locals; week: string | null }) {
	requireRole(locals.user, POLICIES.everyonesHours);
	const db = getDb();
	return {
		today: getTodaysDate(),
		...(await getTeamWeek(db, { week }, locals.user))
	};
}
