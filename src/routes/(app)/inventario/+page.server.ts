import { POLICIES } from '#lib/roles.ts';
import { requireRole } from '#lib/server/actor.ts';
import { rememberFilters } from '#lib/server/list-filters.ts';
import { getDb } from '#lib/server/platform.ts';
import { listCounts } from '#lib/server/services/inventory.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ cookies, locals, platform, url }) => {
	requireRole(locals.user, POLICIES.inventoryCount);
	rememberFilters('inventario', url, cookies);
	const params = url.searchParams;
	const input = {
		from: params.get('desde'),
		to: params.get('hasta'),
		text: params.get('texto'),
		status: params.get('estado'),
		page: params.get('pagina') ?? undefined
	};
	return { counts: await listCounts(getDb(platform), input, locals.user) };
};
