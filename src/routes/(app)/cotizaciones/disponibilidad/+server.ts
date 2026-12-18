import { POLICIES } from '#lib/roles.ts';
import { requireRole } from '#lib/server/actor.ts';
import { getDb } from '#lib/server/platform.ts';
import { getQuoteAvailability } from '#lib/server/services/quotes.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ locals, url }) => {
	requireRole(locals.user, POLICIES.quotes);
	const db = getDb();
	const input = { event_date: url.searchParams.get('evento') };
	return Response.json(await getQuoteAvailability(db, input, locals.user));
};
