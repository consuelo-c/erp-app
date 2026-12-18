import { error, json } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import { POLICIES } from '#lib/roles.ts';
import { requireRole } from '#lib/server/actor.ts';
import { getDb } from '#lib/server/platform.ts';
import { forgetRescheduleWarning, readRescheduleWarning } from '#lib/server/reschedule-warning.ts';
import { listIncidents } from '#lib/server/services/incidents.ts';
import { getEnvelopeAfterPayment } from '#lib/server/services/payments.ts';
import { getDespachosAllows, getOrderDetail } from '#lib/server/services/orders.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ cookies, locals, params, platform, url }) => {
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
	const warning = readRescheduleWarning(cookies);
	forgetRescheduleWarning(cookies, resolve('/(app)/despachos/[id]', { id: params.id }));
	return json({ order, incidents, allows, envelope, warning });
};
