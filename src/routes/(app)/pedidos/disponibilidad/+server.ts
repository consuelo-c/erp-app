import { json } from '@sveltejs/kit';
import { POLICIES } from '#lib/roles.ts';
import { requireRole } from '#lib/server/actor.ts';
import { getDb } from '#lib/server/platform.ts';
import { checkOrderSchedule } from '#lib/server/services/orders.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ locals, platform, url }) => {
	requireRole(locals.user, POLICIES.orders);
	const db = getDb(platform);
	const params = url.searchParams;
	const input = {
		order_id: params.get('pedido'),
		delivery_date: params.get('entrega'),
		pickup_date: params.get('recogida')
	};
	return json(await checkOrderSchedule(db, input, locals.user));
};
