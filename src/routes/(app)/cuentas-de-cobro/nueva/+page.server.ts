import { fail, redirect } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import { POLICIES } from '#lib/roles.ts';
import { requireRole } from '#lib/server/actor.ts';
import { getDb } from '#lib/server/platform.ts';
import { readFreezeDay } from '#lib/server/services/billing-freeze.ts';
import {
	BALANCE_DUE_SQL,
	BILLABLE_ORDER_SQL,
	NET_INSTALLMENTS_SQL
} from '#lib/server/services/order-money.ts';
import { getReceivableIssueForm, issueReceivable } from '#lib/server/services/receivables.ts';
import type { Actions, PageServerLoad } from './$types';

export type PickerOrder = {
	id: number;
	clientName: string;
	eventDate: string;
	orderTotal: number;
	paid: number;
	balance: number;
};

/* PROTOTYPE (#1268): the picker and the Pagado/Saldo figures are read here with raw SQL. */
export const load: PageServerLoad = async ({ locals, url }) => {
	requireRole(locals.user, POLICIES.receivables);
	const db = getDb();
	const orderId = url.searchParams.get('pedido');
	const receivable = await getReceivableIssueForm(db, orderId, locals.user);
	const ids = receivable?.orders.map((order) => order.id) ?? [];
	const where = receivable
		? `orders.id in (${ids.map(() => '?').join(',') || 'null'})`
		: BILLABLE_ORDER_SQL.replaceAll('status', 'orders.status').replaceAll(
				'receivable_id',
				'orders.receivable_id'
			);
	const { results } = await db
		.prepare(
			`select orders.id, contacts.full_name as clientName, orders.event_date as eventDate,
				orders.order_total as orderTotal, ${NET_INSTALLMENTS_SQL} as paid, ${BALANCE_DUE_SQL} as balance
			from orders join contacts on contacts.id = orders.client_id
			where ${where}
			order by orders.event_date desc, orders.id desc limit 60`
		)
		.bind(...ids)
		.all<PickerOrder>();
	return { receivable, figures: results, freezeDay: await readFreezeDay(db) };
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
