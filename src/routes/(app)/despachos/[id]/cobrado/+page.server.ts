import { error, fail, redirect } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import { POLICIES } from '$lib/roles';
import { requireRole } from '$lib/server/actor';
import { getDb } from '$lib/server/platform';
import { getDespachosAllows, getOrderDetail, recordCollected } from '$lib/server/services/orders';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params, platform, url }) => {
	requireRole(locals.user, POLICIES.recordsPayments);
	const actor = locals.user;
	const order = await getOrderDetail(getDb(platform), params.id, actor);
	if (null === order) {
		error(404, 'Ese pedido no existe');
	}
	if (null !== getDespachosAllows(order, actor).collect) {
		redirect(303, `${resolve('/(app)/despachos/[id]', { id: params.id })}${url.search}`);
	}
	const { money } = order;
	const deposit = money.toCollect - money.concepts.INSTALLMENT.pending;
	return {
		order,
		amount: money.toCollect,
		owed: { installment: money.concepts.INSTALLMENT.pending, deposit }
	};
};

export const actions: Actions = {
	default: async ({ locals, params, platform, request, url }) => {
		requireRole(locals.user, POLICIES.recordsPayments);
		const values = { ...Object.fromEntries(await request.formData()), order_id: params.id };
		const result = await recordCollected(getDb(platform), values, locals.user);
		if (!result.ok) {
			return fail(400, { message: result.message, errors: result.errors });
		}
		const query = new URLSearchParams(url.search);
		query.set('pago', String(result.id));
		redirect(303, `${resolve('/(app)/despachos/[id]', { id: params.id })}?${query}`);
	}
};
