import { getTodaysDate } from '#lib/datetime.ts';
import { DIRECTION_PARAM, SORT_PARAM } from '#lib/list-sort.ts';
import { POLICIES } from '#lib/roles.ts';
import { requireRole } from '#lib/server/actor.ts';
import { restoreFilters, saveFilters } from '#lib/server/list-filters.ts';
import { getDb } from '#lib/server/platform.ts';
import { getAuditLog } from '#lib/server/services/reports.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ cookies, locals, url }) => {
	requireRole(locals.user, POLICIES.reports);
	restoreFilters('auditoria', url, cookies);
	const db = getDb();
	const params = url.searchParams;
	const input = {
		from: params.get('desde'),
		to: params.get('hasta'),
		username: params.get('usuario'),
		entityType: params.get('registro'),
		action: params.get('accion'),
		sort: params.get(SORT_PARAM),
		direction: params.get(DIRECTION_PARAM),
		page: params.get('pagina') ?? undefined
	};
	const log = await getAuditLog(db, input, locals.user);
	saveFilters('auditoria', url, cookies);
	return { ...log, today: getTodaysDate() };
};
