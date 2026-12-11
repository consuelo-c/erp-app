import { error, json } from '@sveltejs/kit';
import { POLICIES } from '$lib/roles';
import { requireRole } from '$lib/server/actor';
import { getDb } from '$lib/server/platform';
import { listIncidents } from '$lib/server/services/incidents';
import {
	getDespachosAllows,
	getDespachosPaymentEntry,
	getOrderDetail
} from '$lib/server/services/orders';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ locals, params, platform }) => {
	requireRole(locals.user, POLICIES.anyLogin);
	const db = getDb(platform);
	const order = await getOrderDetail(db, params.id, locals.user);
	if (null === order) {
		error(404, 'Ese pedido no existe');
	}
	const incidents = await listIncidents(db, order.id, locals.user);
	const paymentConcepts = getDespachosPaymentEntry(order, locals.user).concepts;
	const allows = getDespachosAllows(order, locals.user);
	return json({ order, incidents, paymentConcepts, allows });
};
