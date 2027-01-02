import { DIRECTION_PARAM, SORT_PARAM } from '#lib/list-sort.ts';
import { POLICIES } from '#lib/roles.ts';
import { requireRole } from '#lib/server/actor.ts';
import { restoreFilters, saveFilters } from '#lib/server/list-filters.ts';
import { getDb } from '#lib/server/platform.ts';
import { listContacts } from '#lib/server/services/contacts.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ cookies, locals, url }) => {
	requireRole(locals.user, POLICIES.contacts);
	restoreFilters('contactos', url, cookies);
	const db = getDb();
	const input = {
		search: url.searchParams.get('texto') ?? undefined,
		label: url.searchParams.get('etiqueta') ?? undefined,
		sort: url.searchParams.get(SORT_PARAM),
		direction: url.searchParams.get(DIRECTION_PARAM),
		page: url.searchParams.get('pagina') ?? undefined
	};
	const list = await listContacts(db, input, locals.user);
	saveFilters('contactos', url, cookies);
	return { ...list };
};
