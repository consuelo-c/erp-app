import { DIRECTION_PARAM, SORT_PARAM } from '#lib/list-sort.ts';
import { POLICIES } from '#lib/roles.ts';
import { hasAnyRole, requireRole } from '#lib/server/actor.ts';
import { restoreFilters, saveFilters } from '#lib/server/list-filters.ts';
import { getDb } from '#lib/server/platform.ts';
import { getCashBook } from '#lib/server/services/cash.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ cookies, locals, url }) => {
	requireRole(locals.user, POLICIES.readsCashBook);
	const params = url.searchParams;
	restoreFilters('caja', url, cookies);
	const input = {
		from: params.get('desde'),
		to: params.get('hasta'),
		concepts: params.getAll('concepto'),
		text: params.get('texto'),
		method: params.get('metodo'),
		sort: params.get(SORT_PARAM),
		direction: params.get(DIRECTION_PARAM),
		page: params.get('pagina') ?? undefined
	};
	const book = await getCashBook(getDb(), input, locals.user);
	saveFilters('caja', url, cookies);
	return {
		book,
		canRecord: hasAnyRole(locals.user, POLICIES.managesCash)
	};
};
