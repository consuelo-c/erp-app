import { error, fail, redirect } from '@sveltejs/kit';
import { hasCashTab, POLICIES } from '$lib/roles';
import { requireRole, type Actor } from '$lib/server/actor';
import { getDb } from '$lib/server/platform';
import {
	getPaymentForm,
	getReceivablePaymentForm,
	recordPayment
} from '$lib/server/services/payments';
import type { Actions, PageServerLoad } from './$types';
import { getReceivableReturnHref, getReturnHref, withPayment } from './volver';

async function loadReceivable(db: D1Database, cuenta: string, user: Actor) {
	const form = await getReceivablePaymentForm(db, { cuenta }, user);
	if (null === form) {
		error(404, 'Esa cuenta de cobro no existe');
	}
	return {
		order: null,
		receivable: form.receivable,
		offer: form.offer,
		options: form.options,
		activeIncidents: [],
		today: form.today,
		volver: getReceivableReturnHref(form.receivable.id),
		hasCashTab: hasCashTab(user.roles)
	};
}

export const load: PageServerLoad = async ({ locals, platform, url }) => {
	requireRole(locals.user, POLICIES.anyLogin);
	const cuenta = url.searchParams.get('cuenta');
	if (null !== cuenta) {
		return loadReceivable(getDb(platform), cuenta, locals.user);
	}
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
	return { ...form, receivable: null, volver, hasCashTab: hasCashTab(locals.user.roles) };
};

export const actions: Actions = {
	default: async ({ locals, platform, request, url }) => {
		requireRole(locals.user, POLICIES.anyLogin);
		const cuenta = url.searchParams.get('cuenta');
		if (null !== cuenta) {
			const result = await recordPayment(
				getDb(platform),
				{ ...Object.fromEntries(await request.formData()), cuenta },
				locals.user
			);
			if (!result.ok) {
				return fail(400, { message: result.message, errors: result.errors });
			}
			redirect(303, withPayment(getReceivableReturnHref(Number(cuenta)), result.id));
		}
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
