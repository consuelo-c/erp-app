import { error } from '@sveltejs/kit';
import { clientMenu } from '#lib/client-menu.ts';
import { renderTerms } from '#lib/server/markdown.ts';
import { getDb } from '#lib/server/platform.ts';
import {
	findSourceQuoteId,
	getClientTerms,
	getPublicOrder
} from '#lib/server/services/public-orders.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params }) => {
	const db = getDb();
	const order = await getPublicOrder(db, params.token);
	if (null === order) {
		error(404, 'Este pedido ya no está disponible');
	}
	const terms = renderTerms(await getClientTerms(db));
	if (null === locals.user) {
		return { order, terms };
	}
	const links = {
		quoteId: await findSourceQuoteId(db, order.id),
		orderId: order.id,
		receivableId: order.receivableId
	};
	return { order, terms, menu: clientMenu(links, locals.user.roles) };
};
