import { error, fail, redirect } from '@sveltejs/kit';
import { rentedLines } from '#lib/orders.ts';
import { POLICIES } from '#lib/roles.ts';
import { requireRole } from '#lib/server/actor.ts';
import { getDb } from '#lib/server/platform.ts';
import { readPostedJson } from '#lib/server/posted-json.ts';
import { listIncidents, saveIncident } from '#lib/server/services/incidents.ts';
import { getOrderDetail } from '#lib/server/services/orders.ts';
import { getIncidentReturnHref } from './volver';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params, url }) => {
	requireRole(locals.user, POLICIES.anyLogin);
	const db = getDb();
	const order = await getOrderDetail(db, params.id, locals.user);
	if (null === order) {
		error(404, 'Ese pedido no existe');
	}
	const incidents = await listIncidents(db, order.id, locals.user);
	const current = incidents.find((each) => 'ACTIVE' === each.status) ?? null;
	const lines = rentedLines(order.items).map((line) => ({
		id: line.product_id,
		name: line.name,
		variantGroup: null,
		variantName: null,
		rentalPrice: line.unit_price,
		qty: line.qty
	}));
	return {
		order: { id: order.id, clientName: order.client.name },
		lines,
		current,
		older: incidents.filter((each) => each !== current),
		allows: { incident: order.allows.incident, setResponsible: order.allows.setResponsible },
		volver: getIncidentReturnHref(url.searchParams.get('volver'), {
			orderId: order.id,
			roles: locals.user.roles
		})
	};
};

export const actions: Actions = {
	default: async ({ locals, params, request, url }) => {
		requireRole(locals.user, POLICIES.anyLogin);
		const formData = await request.formData();
		const input = {
			order_id: params.id,
			incident_description: formData.get('incident_description') ?? '',
			items: readPostedJson(formData, 'items')
		};
		const result = await saveIncident(getDb(), input, locals.user);
		if (!result.ok) {
			return fail(400, { message: result.message, errors: result.errors });
		}
		redirect(
			303,
			getIncidentReturnHref(url.searchParams.get('volver'), {
				orderId: Number(params.id),
				roles: locals.user.roles
			})
		);
	}
};
