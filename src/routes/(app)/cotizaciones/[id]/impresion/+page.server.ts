import { error } from '@sveltejs/kit';
import { POLICIES } from '#lib/roles.ts';
import { requireRole } from '#lib/server/actor.ts';
import { getDb } from '#lib/server/platform.ts';
import { getQuotePrintout } from '#lib/server/services/quotes.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params, platform }) => {
	requireRole(locals.user, POLICIES.quotes);
	const db = getDb(platform);
	const printout = await getQuotePrintout(db, params.id, locals.user);
	if (null === printout) {
		error(404, 'Esa cotización no existe');
	}
	return { printout };
};
