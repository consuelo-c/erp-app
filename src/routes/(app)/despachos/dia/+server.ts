import { json } from '@sveltejs/kit';
import { POLICIES } from '#lib/roles.ts';
import { requireRole } from '#lib/server/actor.ts';
import { rememberDispatchDay } from '#lib/server/list-filters.ts';
import { getDb } from '#lib/server/platform.ts';
import { getDispatchDay } from '#lib/server/services/dispatch.ts';
import { getDespachosAllows, getOrderDetails } from '#lib/server/services/orders.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ cookies, locals, platform, url }) => {
	requireRole(locals.user, POLICIES.anyLogin);
	const db = getDb(platform);
	const day = await getDispatchDay(db, rememberDispatchDay(url, cookies), locals.user);
	if (day.date !== day.today) {
		return json({ day, details: null, allows: null });
	}
	const ids = [...new Set(day.rows.map((row) => row.id))];
	const details = await getOrderDetails(db, ids, locals.user);
	const allows = [...details].map(([id, detail]) => [id, getDespachosAllows(detail, locals.user!)]);
	return json({ day, details: Object.fromEntries(details), allows: Object.fromEntries(allows) });
};
