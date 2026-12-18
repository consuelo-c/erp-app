import { error, fail, redirect } from '@sveltejs/kit';
import { POLICIES } from '#lib/roles.ts';
import { requireRole, type Actor } from '#lib/server/actor.ts';
import { getDb } from '#lib/server/platform.ts';
import { readPostedJson } from '#lib/server/posted-json.ts';
import {
	correctIncident,
	getIncident,
	reverseIncident,
	setResponsibleParty
} from '#lib/server/services/incidents.ts';
import { getOrderDetail } from '#lib/server/services/orders.ts';
import { getIncidentReturnHref } from '../volver';
import type { Actions, PageServerLoad, RequestEvent } from './$types';

async function findIncident({ params, platform }: RequestEvent, user: Actor) {
	const incident = await getIncident(getDb(platform), Number(params.id), user);
	if (null === incident) {
		error(404, 'Esa novedad no existe');
	}
	return incident;
}

function returnHref({ url }: RequestEvent, orderId: number, user: Actor): string {
	return getIncidentReturnHref(url.searchParams.get('volver'), { orderId, roles: user.roles });
}

export const load: PageServerLoad = async (event) => {
	const { locals, platform } = event;
	requireRole(locals.user, POLICIES.anyLogin);
	const incident = await findIncident(event, locals.user);
	if (!incident.canCorrect) {
		error(403, 'Esta novedad no se puede corregir');
	}
	const order = await getOrderDetail(getDb(platform), incident.orderId, locals.user);
	if (null === order) {
		error(404, 'Ese pedido no existe');
	}
	return { order, incident, volver: returnHref(event, order.id, locals.user) };
};

export const actions: Actions = {
	default: async (event) => {
		const { locals, params, platform, request } = event;
		requireRole(locals.user, POLICIES.anyLogin);
		const { orderId } = await findIncident(event, locals.user);
		const formData = await request.formData();
		const input = {
			id: params.id,
			incident_description: formData.get('incident_description'),
			items: readPostedJson(formData, 'items')
		};
		const result = await correctIncident(getDb(platform), input, locals.user);
		if (!result.ok) {
			return fail(400, { message: result.message, errors: result.errors });
		}
		redirect(303, returnHref(event, orderId, locals.user));
	},
	revertir: async (event) => {
		const { locals, params, platform, request } = event;
		requireRole(locals.user, POLICIES.anyLogin);
		const { orderId } = await findIncident(event, locals.user);
		const { reason } = Object.fromEntries(await request.formData());
		const result = await reverseIncident(getDb(platform), { id: params.id, reason }, locals.user);
		if (!result.ok) {
			return fail(400, { reverseMessage: result.errors.reason ?? result.message });
		}
		redirect(303, returnHref(event, orderId, locals.user));
	},
	responsable: async (event) => {
		const { locals, params, platform, request } = event;
		requireRole(locals.user, POLICIES.anyLogin);
		const { orderId } = await findIncident(event, locals.user);
		const { responsible_party } = Object.fromEntries(await request.formData());
		const input = { id: params.id, responsible_party };
		const result = await setResponsibleParty(getDb(platform), input, locals.user);
		if (!result.ok) {
			return fail(400, { assignMessage: result.errors.responsible_party ?? result.message });
		}
		redirect(303, returnHref(event, orderId, locals.user));
	}
};
