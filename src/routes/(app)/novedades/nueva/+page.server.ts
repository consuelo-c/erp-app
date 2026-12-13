import { error, fail, redirect } from '@sveltejs/kit';
import { POLICIES } from '$lib/roles';
import { requireRole } from '$lib/server/actor';
import { getDb } from '$lib/server/platform';
import { readPostedJson } from '$lib/server/posted-json';
import { reportIncident } from '$lib/server/services/incidents';
import { getOrderDetail } from '$lib/server/services/orders';
import { getIncidentReturnHref } from '../volver';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, platform, url }) => {
	requireRole(locals.user, POLICIES.anyLogin);
	const db = getDb(platform);
	const orderId = url.searchParams.get('pedido') ?? '';
	const order = await getOrderDetail(db, orderId, locals.user);
	if (null === order) {
		error(404, 'Ese pedido no existe');
	}
	const volver = getIncidentReturnHref(url.searchParams.get('volver'), {
		orderId: order.id,
		roles: locals.user.roles
	});
	return { order, volver };
};

export const actions: Actions = {
	default: async ({ locals, platform, request, url }) => {
		requireRole(locals.user, POLICIES.anyLogin);
		const db = getDb(platform);
		const formData = await request.formData();
		const orderId = url.searchParams.get('pedido') ?? '';
		const input = {
			order_id: orderId,
			incident_description: formData.get('incident_description'),
			items: readPostedJson(formData, 'items')
		};
		const result = await reportIncident(db, input, locals.user);
		if (!result.ok) {
			return fail(400, { message: result.message, errors: result.errors });
		}
		const volver = getIncidentReturnHref(url.searchParams.get('volver'), {
			orderId: Number(orderId),
			roles: locals.user.roles
		});
		redirect(303, volver);
	}
};
