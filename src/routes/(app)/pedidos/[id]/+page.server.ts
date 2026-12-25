import { error, fail } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import { getSafeVolver } from '#lib/navigation.ts';
import { POLICIES } from '#lib/roles.ts';
import { hasAnyRole, requireRole } from '#lib/server/actor.ts';
import { correctStatusAction } from '#lib/server/correct-status-action.ts';
import { addNoteAction, changeNoteAction } from '#lib/server/note-actions.ts';
import { getDb } from '#lib/server/platform.ts';
import { listIncidents } from '#lib/server/services/incidents.ts';
import { getEnvelopeAfterPayment } from '#lib/server/services/payments.ts';
import { accountantWarning } from '#lib/receivable-freeze.ts';
import {
	cancelOrder,
	getOrderBilling,
	getOrderDetail,
	getPublicToken
} from '#lib/server/services/orders.ts';
import { getSourceQuoteId } from '#lib/server/services/quotes.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params, url }) => {
	requireRole(locals.user, POLICIES.orders);
	const db = getDb();
	const order = await getOrderDetail(db, params.id, locals.user);
	if (null === order) {
		error(404, 'Ese pedido no existe');
	}
	const incidents = await listIncidents(db, order.id, locals.user);
	const publicToken = await getPublicToken(db, order.id, locals.user);
	const quoteId = await getSourceQuoteId(db, order.id, locals.user);
	const billing = await getOrderBilling(db, order, locals.user);
	const accountantNotice = billing?.isInAccounting ? accountantWarning(billing.receivableId) : null;
	const readsCashBook = hasAnyRole(locals.user, POLICIES.readsCashBook);
	const envelope = await getEnvelopeAfterPayment(
		db,
		{ order, movementId: url.searchParams.get('pago') },
		locals.user
	);
	const volver = getSafeVolver(url.searchParams.get('volver'), resolve('/(app)/pedidos'));
	return {
		volver,
		order,
		incidents,
		publicToken,
		quoteId,
		readsCashBook,
		envelope,
		accountantNotice
	};
};

export const actions: Actions = {
	cancelar: async ({ locals, params, request }) => {
		requireRole(locals.user, POLICIES.orders);
		const db = getDb();
		const { reason } = Object.fromEntries(await request.formData());
		const input = { id: params.id, reason };
		const result = await cancelOrder(db, input, locals.user);
		if (result.ok) {
			return { cancelled: true };
		}
		return fail(400, { cancelMessage: result.errors.reason ?? result.message });
	},
	corregir: async (event) => {
		requireRole(event.locals.user, POLICIES.orders);
		return correctStatusAction(event);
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
