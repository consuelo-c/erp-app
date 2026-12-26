import { DIRECTION_PARAM, SORT_PARAM } from '#lib/list-sort.ts';
import { POLICIES } from '#lib/roles.ts';
import { requireRole } from '#lib/server/actor.ts';
import { isRestored, restoreFilters, saveFilters } from '#lib/server/list-filters.ts';
import { getDb } from '#lib/server/platform.ts';
import { listQuotes } from '#lib/server/services/quotes.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ cookies, locals, url }) => {
	requireRole(locals.user, POLICIES.quotes);
	restoreFilters('cotizaciones', url, cookies);
	const db = getDb();
	const params = url.searchParams;
	const input = {
		text: params.get('texto'),
		from: params.get('desde'),
		to: params.get('hasta'),
		sort: params.get(SORT_PARAM),
		direction: params.get(DIRECTION_PARAM),
		page: params.get('pagina') ?? undefined
	};
	const list = await listQuotes(db, input, locals.user);
	saveFilters('cotizaciones', url, cookies);
	return { ...list, hasRestoredFilters: isRestored(url) };
};
