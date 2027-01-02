import { DIRECTION_PARAM, SORT_PARAM } from '#lib/list-sort.ts';
import { POLICIES } from '#lib/roles.ts';
import { hasAnyRole, requireRole } from '#lib/server/actor.ts';
import { restoreFilters, saveFilters } from '#lib/server/list-filters.ts';
import { getDb } from '#lib/server/platform.ts';
import { listHandoverPeople, listHandovers } from '#lib/server/services/cash-handovers.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ cookies, locals, url }) => {
	requireRole(locals.user, POLICIES.readsCashTab);
	restoreFilters('efectivo', url, cookies);
	const db = getDb();
	const params = url.searchParams;
	const input = {
		from: params.get('desde'),
		to: params.get('hasta'),
		person: params.get('persona'),
		sort: params.get(SORT_PARAM),
		direction: params.get(DIRECTION_PARAM),
		page: params.get('pagina') ?? undefined
	};
	const [list, people] = await Promise.all([
		listHandovers(db, input, locals.user),
		hasAnyRole(locals.user, POLICIES.managesCash) ? listHandoverPeople(db, locals.user) : []
	]);
	saveFilters('efectivo', url, cookies);
	return { ...list, people };
};
