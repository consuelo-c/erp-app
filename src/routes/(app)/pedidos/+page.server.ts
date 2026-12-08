import { POLICIES } from '$lib/roles';
import { requireRole } from '$lib/server/actor';
import { rememberFilters } from '$lib/server/list-filters';
import { getDb } from '$lib/server/platform';
import { listOrders } from '$lib/server/services/orders';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ cookies, locals, platform, url }) => {
	requireRole(locals.user, POLICIES.orders);
	rememberFilters('pedidos', url, cookies);
	const db = getDb(platform);
	const params = url.searchParams;
	const input = {
		text: params.get('texto'),
		from: params.get('desde'),
		to: params.get('hasta'),
		hasIncident: params.get('novedad'),
		page: params.get('pagina') ?? undefined
	};
	return listOrders(db, input, locals.user);
};
