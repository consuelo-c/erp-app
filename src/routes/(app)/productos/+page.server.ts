import { DIRECTION_PARAM, SORT_PARAM } from '#lib/list-sort.ts';
import { POLICIES } from '#lib/roles.ts';
import { hasAnyRole, requireRole } from '#lib/server/actor.ts';
import { restoreFilters, saveFilters } from '#lib/server/list-filters.ts';
import { getDb } from '#lib/server/platform.ts';
import { listProducts } from '#lib/server/services/products.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ cookies, locals, url }) => {
	requireRole(locals.user, POLICIES.products);
	restoreFilters('productos', url, cookies);
	const db = getDb();
	const input = {
		search: url.searchParams.get('texto') ?? undefined,
		category: url.searchParams.get('categoria') ?? undefined,
		status: url.searchParams.get('estado') ?? undefined,
		sort: url.searchParams.get(SORT_PARAM),
		direction: url.searchParams.get(DIRECTION_PARAM),
		page: url.searchParams.get('pagina') ?? undefined
	};
	const list = await listProducts(db, input, locals.user);
	saveFilters('productos', url, cookies);
	return {
		...list,
		canEdit: hasAnyRole(locals.user, POLICIES.manageProducts)
	};
};
