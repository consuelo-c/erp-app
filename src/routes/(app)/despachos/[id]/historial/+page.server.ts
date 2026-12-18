import { error } from '@sveltejs/kit';
import { POLICIES } from '#lib/roles.ts';
import { requireRole } from '#lib/server/actor.ts';
import { getDb } from '#lib/server/platform.ts';
import { getOrderTimeline } from '#lib/server/services/orders.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params, platform }) => {
	requireRole(locals.user, POLICIES.anyLogin);
	const db = getDb(platform);
	const entries = await getOrderTimeline(db, params.id, locals.user);
	if (null === entries) {
		error(404, 'Ese pedido no existe');
	}
	return { orderId: Number(params.id), entries };
};
