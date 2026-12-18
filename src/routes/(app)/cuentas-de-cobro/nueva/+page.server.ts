import { fail, redirect } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import { POLICIES } from '#lib/roles.ts';
import { requireRole } from '#lib/server/actor.ts';
import { getDb } from '#lib/server/platform.ts';
import { getReceivableIssueForm, issueReceivable } from '#lib/server/services/receivables.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, platform, url }) => {
	requireRole(locals.user, POLICIES.receivables);
	const db = getDb(platform);
	const orderId = url.searchParams.get('pedido');
	return { receivable: await getReceivableIssueForm(db, orderId, locals.user) };
};

export const actions: Actions = {
	default: async ({ locals, platform, request }) => {
		requireRole(locals.user, POLICIES.receivables);
		const db = getDb(platform);
		const posted = await request.formData();
		const input = { orders: posted.getAll('orders'), payment_terms: posted.get('payment_terms') };
		const result = await issueReceivable(db, input, locals.user);
		if (!result.ok) {
			return fail(400, result);
		}
		redirect(303, resolve('/(app)/cuentas-de-cobro/[id]', { id: String(result.id) }));
	}
};
