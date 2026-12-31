// PROTOTYPE (#1378): throwaway, read-only. Never merged; lives on prototype/1378-novedades-page.
import { error } from '@sveltejs/kit';
import { POLICIES } from '#lib/roles.ts';
import { hasAnyRole, requireRole } from '#lib/server/actor.ts';
import { getDb } from '#lib/server/platform.ts';
import { listIncidents } from '#lib/server/services/incidents.ts';
import { getOrderDetail } from '#lib/server/services/orders.ts';
import { rentedLines } from '#lib/orders.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params }) => {
	requireRole(locals.user, POLICIES.anyLogin);
	const db = getDb();
	const order = await getOrderDetail(db, params.id, locals.user);
	if (null === order) {
		error(404, 'Ese pedido no existe');
	}
	const incidents = await listIncidents(db, order.id, locals.user);
	const active = incidents.filter((each) => 'ACTIVE' === each.status);
	const current = active[0] ?? null;
	const lines = rentedLines(order.items).map((line) => ({
		id: line.product_id,
		name: line.name,
		variantGroup: null,
		variantName: null,
		rentalPrice: line.unit_price,
		qty: line.qty
	}));
	return {
		order: { id: order.id, clientName: order.client.name },
		lines,
		current,
		older: incidents.filter((each) => each !== current),
		canSetResponsible: hasAnyRole(locals.user, POLICIES.incidents)
	};
};
