import { error, fail } from '@sveltejs/kit';
import { POLICIES } from '$lib/roles';
import { hasAnyRole, requireRole } from '$lib/server/actor';
import { addNoteAction, changeNoteAction } from '$lib/server/note-actions';
import { getDb } from '$lib/server/platform';
import {
	listIncidents,
	reverseIncident,
	setResponsibleParty
} from '$lib/server/services/incidents';
import { getEnvelopeAfterPayment } from '$lib/server/services/payments';
import { cancelOrder, getOrderDetail, getPublicToken } from '$lib/server/services/orders';
import { getSourceQuoteId } from '$lib/server/services/quotes';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params, platform, url }) => {
	requireRole(locals.user, POLICIES.orders);
	const db = getDb(platform);
	const order = await getOrderDetail(db, params.id, locals.user);
	if (null === order) {
		error(404, 'Ese pedido no existe');
	}
	const incidents = await listIncidents(db, order.id, locals.user);
	const publicToken = await getPublicToken(db, order.id, locals.user);
	const quoteId = await getSourceQuoteId(db, order.id, locals.user);
	const readsCashBook = hasAnyRole(locals.user, POLICIES.readsCashBook);
	const envelope = await getEnvelopeAfterPayment(
		db,
		{ order, movementId: url.searchParams.get('pago') },
		locals.user
	);
	return { order, incidents, publicToken, quoteId, readsCashBook, envelope };
};

export const actions: Actions = {
	cancelar: async ({ locals, params, platform, request }) => {
		requireRole(locals.user, POLICIES.orders);
		const db = getDb(platform);
		const { reason } = Object.fromEntries(await request.formData());
		const input = { id: params.id, reason };
		const result = await cancelOrder(db, input, locals.user);
		if (result.ok) {
			return { cancelled: true };
		}
		return fail(400, { cancelMessage: result.errors.reason ?? result.message });
	},
	revertir: async ({ locals, platform, request }) => {
		requireRole(locals.user, POLICIES.orders);
		const db = getDb(platform);
		const { id, reason } = Object.fromEntries(await request.formData());
		const result = await reverseIncident(db, { id, reason }, locals.user);
		if (result.ok) {
			return { reversed: true };
		}
		return fail(400, { reverseMessage: result.errors.reason ?? result.message });
	},
	responsable: async ({ locals, platform, request }) => {
		requireRole(locals.user, POLICIES.incidents);
		const db = getDb(platform);
		const { id, responsible_party } = Object.fromEntries(await request.formData());
		const input = { id, responsible_party };
		const result = await setResponsibleParty(db, input, locals.user);
		return result.ok ? { assigned: true } : fail(400, { assignMessage: result.message });
	},
	agregarNota: async (event) => {
		requireRole(event.locals.user, POLICIES.orders);
		return addNoteAction(event, { subject: 'ORDER', id: event.params.id });
	},
	cambiarNota: async (event) => {
		requireRole(event.locals.user, POLICIES.orders);
		return changeNoteAction(event);
	}
};
