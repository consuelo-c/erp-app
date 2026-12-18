import { error } from '@sveltejs/kit';
import { POLICIES } from '#lib/roles.ts';
import { requireRole } from '#lib/server/actor.ts';
import { getDb } from '#lib/server/platform.ts';
import { getOrderPrintout } from '#lib/server/services/orders.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params }) => {
	requireRole(locals.user, POLICIES.orders);
	const db = getDb();
	const printout = await getOrderPrintout(db, params.id, locals.user);
	if (null === printout) {
		error(404, 'Ese pedido no existe');
	}
	return { printout };
};
