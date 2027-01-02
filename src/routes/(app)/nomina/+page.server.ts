import { DIRECTION_PARAM, SORT_PARAM } from '#lib/list-sort.ts';
import { POLICIES } from '#lib/roles.ts';
import { requireRole } from '#lib/server/actor.ts';
import { restoreFilters, saveFilters } from '#lib/server/list-filters.ts';
import { getDb } from '#lib/server/platform.ts';
import { listPayrollRuns } from '#lib/server/services/payroll.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ cookies, locals, url }) => {
	requireRole(locals.user, POLICIES.payroll);
	restoreFilters('nomina', url, cookies);
	const params = url.searchParams;
	const input = {
		from: params.get('desde'),
		to: params.get('hasta'),
		text: params.get('texto'),
		status: params.get('estado'),
		sort: params.get(SORT_PARAM),
		direction: params.get(DIRECTION_PARAM),
		page: params.get('pagina') ?? undefined
	};
	const runs = await listPayrollRuns(getDb(), input, locals.user);
	saveFilters('nomina', url, cookies);
	return {
		runs
	};
};
