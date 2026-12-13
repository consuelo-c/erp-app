import { error, fail, redirect } from '@sveltejs/kit';
import { hasCashTab, POLICIES } from '$lib/roles';
import { requireRole } from '$lib/server/actor';
import { getDb } from '$lib/server/platform';
import { getPaymentForm, recordPayment } from '$lib/server/services/payments';
import type { Actions, PageServerLoad } from './$types';
import { getReturnHref, withPayment } from './volver';

export const load: PageServerLoad = async ({ locals, platform, url }) => {
	requireRole(locals.user, POLICIES.anyLogin);
	const pedido = url.searchParams.get('pedido');
	if (null === pedido) {
		error(404, 'Falta el pedido');
	}
	const form = await getPaymentForm(getDb(platform), { pedido }, locals.user);
	if (null === form) {
		error(404, 'Ese pedido no existe');
	}
	const volver = getReturnHref(url.searchParams.get('volver'), {
		orderId: form.order.id,
		roles: locals.user.roles
	});
	return { ...form, volver, hasCashTab: hasCashTab(locals.user.roles) };
};

export const actions: Actions = {
	default: async ({ locals, platform, request, url }) => {
		requireRole(locals.user, POLICIES.anyLogin);
		const pedido = url.searchParams.get('pedido');
		const values = { ...Object.fromEntries(await request.formData()), pedido };
		const result = await recordPayment(getDb(platform), values, locals.user);
		if (!result.ok) {
			return fail(400, { message: result.message, errors: result.errors });
		}
		const volver = getReturnHref(url.searchParams.get('volver'), {
			orderId: Number(pedido),
			roles: locals.user.roles
		});
		redirect(303, withPayment(volver, result.id));
	}
};
