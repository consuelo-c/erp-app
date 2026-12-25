import { POLICIES } from '#lib/roles.ts';
import { hasAnyRole, requireRole } from '#lib/server/actor.ts';
import { isRestored, rememberFilters } from '#lib/server/list-filters.ts';
import { getDb } from '#lib/server/platform.ts';
import { listProducts } from '#lib/server/services/products.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ cookies, locals, url }) => {
	requireRole(locals.user, POLICIES.products);
	rememberFilters('productos', url, cookies);
	const db = getDb();
	const input = {
		search: url.searchParams.get('texto') ?? undefined,
		category: url.searchParams.get('categoria') ?? undefined
	};
	return {
		...(await listProducts(db, input, locals.user)),
		canEdit: hasAnyRole(locals.user, POLICIES.manageProducts),
		hasRestoredFilters: isRestored(url)
	};
};
