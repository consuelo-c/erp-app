import { DIRECTION_PARAM, SORT_PARAM } from '#lib/list-sort.ts';
import { POLICIES } from '#lib/roles.ts';
import { requireRole } from '#lib/server/actor.ts';
import { restoreFilters, saveFilters } from '#lib/server/list-filters.ts';
import { getDb } from '#lib/server/platform.ts';
import { listRoster } from '#lib/server/services/employees.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ cookies, locals, url }) => {
	requireRole(locals.user, POLICIES.employees);
	restoreFilters('personal', url, cookies);
	const params = url.searchParams;
	const input = {
		text: params.get('texto'),
		status: params.get('estado') ?? undefined,
		sort: params.get(SORT_PARAM),
		direction: params.get(DIRECTION_PARAM),
		page: params.get('pagina') ?? undefined
	};
	const roster = await listRoster(getDb(), input, locals.user);
	saveFilters('personal', url, cookies);
	return roster;
};
