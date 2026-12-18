import { error, fail, redirect } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import { POLICIES } from '#lib/roles.ts';
import { requireRole } from '#lib/server/actor.ts';
import { getDb } from '#lib/server/platform.ts';
import {
	getReceivableDetail,
	getReceivableEditForm,
	updateReceivable
} from '#lib/server/services/receivables.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params, platform }) => {
	requireRole(locals.user, POLICIES.receivables);
	const db = getDb(platform);
	const [receivable, detail] = await Promise.all([
		getReceivableEditForm(db, params.id, locals.user),
		getReceivableDetail(db, params.id, locals.user)
	]);
	if (null === receivable || null === detail) {
		error(404, 'Esa cuenta de cobro no existe');
	}
	if (null !== detail.allows.edit) {
		redirect(303, resolve('/(app)/cuentas-de-cobro/[id]', { id: String(detail.id) }));
	}
	return { receivable };
};

export const actions: Actions = {
	default: async ({ locals, params, platform, request }) => {
		requireRole(locals.user, POLICIES.receivables);
		const db = getDb(platform);
		const posted = await request.formData();
		const input = {
			id: params.id,
			orders: posted.getAll('orders'),
			payment_terms: posted.get('payment_terms')
		};
		const result = await updateReceivable(db, input, locals.user);
		if (!result.ok) {
			return fail(400, result);
		}
		redirect(303, resolve('/(app)/cuentas-de-cobro/[id]', { id: params.id }));
	}
};
