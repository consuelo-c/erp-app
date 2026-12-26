import { fail, redirect } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import { POLICIES } from '#lib/roles.ts';
import { requireRole } from '#lib/server/actor.ts';
import { getDb } from '#lib/server/platform.ts';
import {
	getReceivableIssueForm,
	issueReceivable,
	listBillableOrders
} from '#lib/server/services/receivables.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, url }) => {
	requireRole(locals.user, POLICIES.receivables);
	const db = getDb();
	const orderId = url.searchParams.get('pedido');
	const receivable = await getReceivableIssueForm(db, orderId, locals.user);
	if (null !== receivable) {
		return { receivable, picker: null, text: '' };
	}
	const text = url.searchParams.get('texto') ?? '';
	const picker = await listBillableOrders(db, { text }, locals.user);
	return { receivable, picker, text };
};

export const actions: Actions = {
	default: async ({ locals, request }) => {
		requireRole(locals.user, POLICIES.receivables);
		const db = getDb();
		const posted = await request.formData();
		const input = { orders: posted.getAll('orders'), payment_terms: posted.get('payment_terms') };
		const result = await issueReceivable(db, input, locals.user);
		if (!result.ok) {
			return fail(400, result);
		}
		redirect(303, resolve('/(app)/cuentas-de-cobro/[id]', { id: String(result.id) }));
	}
};
