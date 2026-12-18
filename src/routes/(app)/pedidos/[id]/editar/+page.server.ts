import { error, fail, redirect } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import { isTripLocked } from '#lib/orders.ts';
import { POLICIES } from '#lib/roles.ts';
import { requireRole } from '#lib/server/actor.ts';
import { getDb } from '#lib/server/platform.ts';
import {
	getOrderBilling,
	getOrderDetail,
	getOrderFormOptions,
	updateOrder
} from '#lib/server/services/orders.ts';
import { readPostedJson } from '#lib/server/posted-json.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params, platform }) => {
	requireRole(locals.user, POLICIES.orders);
	const db = getDb(platform);
	const [order, options] = await Promise.all([
		getOrderDetail(db, params.id, locals.user),
		getOrderFormOptions(db, locals.user)
	]);
	if (null === order) {
		error(404, 'Ese pedido no existe');
	}
	if (null !== order.allows.edit) {
		redirect(303, resolve('/(app)/pedidos/[id]', { id: String(order.id) }));
	}
	const billing = await getOrderBilling(db, order, locals.user);
	const { roles } = locals.user;
	const locks = {
		delivery: isTripLocked('delivery', order.status, roles),
		pickup: isTripLocked('pickup', order.status, roles)
	};
	return { order, options, billing, locks };
};

export const actions: Actions = {
	default: async ({ locals, params, platform, request }) => {
		requireRole(locals.user, POLICIES.orders);
		const db = getDb(platform);
		const posted = readPostedJson(await request.formData(), 'order');
		const order = { ...(posted as object), id: params.id };
		const result = await updateOrder(db, order, locals.user);
		if (!result.ok) {
			return fail(400, result);
		}
		redirect(303, `${resolve('/(app)/pedidos/[id]', { id: params.id })}?guardado`);
	}
};
