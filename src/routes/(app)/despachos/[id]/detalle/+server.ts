import { error, json } from '@sveltejs/kit';
import { POLICIES } from '$lib/roles';
import { requireRole } from '$lib/server/actor';
import { getDb } from '$lib/server/platform';
import { listIncidents } from '$lib/server/services/incidents';
import { getEnvelopeAfterPayment } from '$lib/server/services/payments';
import { getDespachosAllows, getOrderDetail } from '$lib/server/services/orders';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ locals, params, platform, url }) => {
	requireRole(locals.user, POLICIES.anyLogin);
	const db = getDb(platform);
	const order = await getOrderDetail(db, params.id, locals.user);
	if (null === order) {
		error(404, 'Ese pedido no existe');
	}
	const incidents = await listIncidents(db, order.id, locals.user);
	const allows = getDespachosAllows(order, locals.user);
	const envelope = await getEnvelopeAfterPayment(
		db,
		{ order, movementId: url.searchParams.get('pago') },
		locals.user
	);
	return json({ order, incidents, allows, envelope });
};
