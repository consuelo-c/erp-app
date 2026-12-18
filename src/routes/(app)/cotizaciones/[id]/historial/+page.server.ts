import { error } from '@sveltejs/kit';
import { POLICIES } from '#lib/roles.ts';
import { requireRole } from '#lib/server/actor.ts';
import { getDb } from '#lib/server/platform.ts';
import { getQuoteTimeline } from '#lib/server/services/quotes.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params }) => {
	requireRole(locals.user, POLICIES.quotes);
	const db = getDb();
	const entries = await getQuoteTimeline(db, params.id, locals.user);
	if (null === entries) {
		error(404, 'Esa cotización no existe');
	}
	return { quoteId: Number(params.id), entries };
};
