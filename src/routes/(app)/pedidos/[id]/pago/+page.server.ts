import { error, fail, redirect } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import { getTodaysDate } from '$lib/datetime';
import { POLICIES } from '$lib/roles';
import { requireRole } from '$lib/server/actor';
import { getDb } from '$lib/server/platform';
import {
	getOrderDetail,
	getPaymentOptions,
	offeredPaymentConcepts,
	recordOrderPayment
} from '$lib/server/services/orders';
import { listActiveIncidents } from '$lib/server/services/incidents';
import type { Actions, PageServerLoad } from './$types';

// The payment entry: the order's money statement, which Valor and the warnings read, the accounts Cuenta de
// destino is pre-filled from, and its concepts. With none to offer, back to the order.
export const load: PageServerLoad = async ({ locals, params, platform }) => {
	requireRole(locals.user, POLICIES.orders);
	const db = getDb(platform);
	const order = await getOrderDetail(db, params.id, locals.user);
	if (null === order) {
		error(404, 'Ese pedido no existe');
	}
	const concepts = offeredPaymentConcepts(order, locals.user);
	if (0 === concepts.length) {
		redirect(303, resolve('/(app)/pedidos/[id]', { id: params.id }));
	}
	return {
		order,
		concepts,
		options: await getPaymentOptions(db, order, locals.user),
		activeIncidents: order.hasIncident ? await listActiveIncidents(db, order.id, locals.user) : [],
		today: getTodaysDate()
	};
};

export const actions: Actions = {
	// Saved, the order shows the new payment and offers its receipt.
	default: async ({ locals, params, platform, request }) => {
		requireRole(locals.user, POLICIES.orders);
		const db = getDb(platform);
		const values = { ...Object.fromEntries(await request.formData()), order_id: params.id };
		const result = await recordOrderPayment(db, values, locals.user);
		if (!result.ok) {
			return fail(400, { message: result.message, errors: result.errors });
		}
		const query = new URLSearchParams({ pago: String(result.id) });
		redirect(303, `${resolve('/(app)/pedidos/[id]', { id: params.id })}?${query}`);
	}
};
