import { POLICIES } from '#lib/roles.ts';
import { requireRole } from '#lib/server/actor.ts';
import { rememberFilters } from '#lib/server/list-filters.ts';
import { getDb } from '#lib/server/platform.ts';
import { listContacts } from '#lib/server/services/contacts.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ cookies, locals, platform, url }) => {
	requireRole(locals.user, POLICIES.contacts);
	rememberFilters('contactos', url, cookies);
	const db = getDb(platform);
	const input = {
		search: url.searchParams.get('texto') ?? undefined,
		label: url.searchParams.get('etiqueta') ?? undefined,
		page: url.searchParams.get('pagina') ?? undefined
	};
	return listContacts(db, input, locals.user);
};
