import { POLICIES } from '#lib/roles.ts';
import { requireRole } from '#lib/server/actor.ts';
import { isRestored, restoreFilters, saveFilters } from '#lib/server/list-filters.ts';
import { getDb } from '#lib/server/platform.ts';
import { listHandoverPeople, listHandovers } from '#lib/server/services/cash-handovers.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ cookies, locals, url }) => {
	requireRole(locals.user, POLICIES.managesCash);
	restoreFilters('entregas', url, cookies);
	const db = getDb();
	const params = url.searchParams;
	const input = {
		from: params.get('desde'),
		to: params.get('hasta'),
		person: params.get('persona'),
		page: params.get('pagina') ?? undefined
	};
	const [list, people] = await Promise.all([
		listHandovers(db, input, locals.user),
		listHandoverPeople(db, locals.user)
	]);
	saveFilters('entregas', url, cookies);
	return { ...list, people, hasRestoredFilters: isRestored(url) };
};
