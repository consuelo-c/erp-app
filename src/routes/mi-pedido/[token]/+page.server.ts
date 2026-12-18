import { error, redirect } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import { POLICIES } from '#lib/roles.ts';
import { hasAnyRole } from '#lib/server/actor.ts';
import { renderTerms } from '#lib/server/markdown.ts';
import { getDb } from '#lib/server/platform.ts';
import {
	findOrderIdByToken,
	getClientTerms,
	getPublicOrder
} from '#lib/server/services/public-orders.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params, platform }) => {
	const db = getDb(platform);
	if (null !== locals.user) {
		const id = await findOrderIdByToken(db, params.token);
		if (null !== id) {
			redirect(
				303,
				hasAnyRole(locals.user, POLICIES.orders)
					? resolve('/(app)/pedidos/[id]', { id: String(id) })
					: resolve('/(app)/despachos/[id]', { id: String(id) })
			);
		}
	}
	const order = await getPublicOrder(db, params.token);
	if (null === order) {
		error(404, 'Este pedido ya no está disponible');
	}
	return { order, terms: renderTerms(await getClientTerms(db)) };
};
