import { POLICIES } from '#lib/roles.ts';
import { requireRole } from '#lib/server/actor.ts';
import { rememberFilters } from '#lib/server/list-filters.ts';
import { getDb } from '#lib/server/platform.ts';
import { listQuotes } from '#lib/server/services/quotes.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ cookies, locals, platform, url }) => {
	requireRole(locals.user, POLICIES.quotes);
	rememberFilters('cotizaciones', url, cookies);
	const db = getDb(platform);
	const params = url.searchParams;
	const input = {
		text: params.get('texto'),
		from: params.get('desde'),
		to: params.get('hasta'),
		page: params.get('pagina') ?? undefined
	};
	return listQuotes(db, input, locals.user);
};
