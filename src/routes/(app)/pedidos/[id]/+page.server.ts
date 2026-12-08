import { error, fail } from '@sveltejs/kit';
import { POLICIES } from '$lib/roles';
import { hasAnyRole, requireRole, type Actor } from '$lib/server/actor';
import { addNoteAction, changeNoteAction } from '$lib/server/note-actions';
import { getDb } from '$lib/server/platform';
import {
	listIncidents,
	reverseIncident,
	setResponsibleParty
} from '$lib/server/services/incidents';
import {
	cancelOrder,
	getOrderDetail,
	getPublicToken,
	offeredPaymentConcepts,
	type OrderDetail
} from '$lib/server/services/orders';
import { getSourceQuoteId } from '$lib/server/services/quotes';
import { getReceivableIssueForm } from '$lib/server/services/receivables';
import type { Actions, PageServerLoad } from './$types';

async function getPaymentActions(db: D1Database, order: OrderDetail, actor: Actor) {
	const paymentConcepts = offeredPaymentConcepts(order, actor);
	const form = await getReceivableIssueForm(db, order.id, actor);
	return { paymentConcepts, canIssueReceivable: null !== form };
}

export const load: PageServerLoad = async ({ locals, params, platform }) => {
	requireRole(locals.user, POLICIES.orders);
	const db = getDb(platform);
	const order = await getOrderDetail(db, params.id, locals.user);
	if (null === order) {
		error(404, 'Ese pedido no existe');
	}
	const incidents = await listIncidents(db, order.id, locals.user);
	const publicToken = await getPublicToken(db, order.id, locals.user);
	const quoteId = await getSourceQuoteId(db, order.id, locals.user);
	const paymentActions = await getPaymentActions(db, order, locals.user);
	const readsCashBook = hasAnyRole(locals.user, POLICIES.readsCashBook);
	return { order, incidents, publicToken, quoteId, readsCashBook, ...paymentActions };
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
