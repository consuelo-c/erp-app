import { POLICIES } from '$lib/roles';
import { requireRole } from '$lib/server/actor';
import { rememberFilters } from '$lib/server/list-filters';
import { getDb } from '$lib/server/platform';
import { listOrders } from '$lib/server/services/orders';
import type { PageServerLoad } from './$types';

// The filters live in the URL, so a filtered list can be shared and reloaded: `?texto=` (name or
// phone), `?desde=` and `?hasta=` (the delivery date: this week's when absent, no bound when empty),
// `?novedad=1`, and `?pagina=`, the page shown. An old link's `?entrega=` or `?estado=` is ignored.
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
