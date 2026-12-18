import { error, json } from '@sveltejs/kit';
import { POLICIES } from '#lib/roles.ts';
import { requireRole } from '#lib/server/actor.ts';
import { getDb } from '#lib/server/platform.ts';
import { getOrderChange } from '#lib/server/services/orders.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ locals, params, platform }) => {
	requireRole(locals.user, POLICIES.orders);
	const db = getDb(platform);
	const input = { order: params.id, event: params.evento };
	const changes = await getOrderChange(db, input, locals.user);
	if (null === changes) {
		error(404, 'Esa edición no existe');
	}
	return json(changes);
};
