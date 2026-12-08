import { json } from '@sveltejs/kit';
import { POLICIES } from '$lib/roles';
import { requireRole } from '$lib/server/actor';
import { rememberDispatchDay } from '$lib/server/list-filters';
import { getDb } from '$lib/server/platform';
import { getDispatchDay } from '$lib/server/services/dispatch';
import { getOrderDetail } from '$lib/server/services/orders';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ cookies, locals, platform, url }) => {
	requireRole(locals.user, POLICIES.anyLogin);
	const db = getDb(platform);
	const day = await getDispatchDay(db, rememberDispatchDay(url, cookies), locals.user);
	if (day.date !== day.today) {
		return json({ day, details: null });
	}
	const ids = [...new Set(day.rows.map((row) => row.id))];
	const details = await Promise.all(
		ids.map(async (id) => [id, await getOrderDetail(db, id, locals.user)] as const)
	);
	return json({
		day,
		details: Object.fromEntries(details.filter(([, detail]) => null !== detail))
	});
};
