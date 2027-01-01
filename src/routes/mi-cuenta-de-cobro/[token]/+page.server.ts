import { error } from '@sveltejs/kit';
import { clientMenuForOrders } from '#lib/client-menu.ts';
import { getDb } from '#lib/server/platform.ts';
import { findSourceQuoteIds } from '#lib/server/services/public-orders.ts';
import { getReceivablePrintoutByToken } from '#lib/server/services/receivables.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params }) => {
	const db = getDb();
	const printout = await getReceivablePrintoutByToken(db, params.token);
	if (null === printout) {
		error(404, 'Esta cuenta de cobro ya no está disponible');
	}
	if (null === locals.user) {
		return { printout };
	}
	const quoteIds = await findSourceQuoteIds(
		db,
		printout.orders.map(({ id }) => id)
	);
	const orders = printout.orders.map(({ id }) => ({
		orderId: id,
		quoteId: quoteIds.get(id) ?? null
	}));
	const menu = clientMenuForOrders({ orders, receivableId: printout.id }, locals.user.roles);
	return { printout, menu };
};
