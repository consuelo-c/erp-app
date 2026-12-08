import { error, json } from '@sveltejs/kit';
import { POLICIES } from '$lib/roles';
import { requireRole } from '$lib/server/actor';
import { getDb } from '$lib/server/platform';
import { getQuoteChange } from '$lib/server/services/quotes';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ locals, params, platform }) => {
	requireRole(locals.user, POLICIES.quotes);
	const db = getDb(platform);
	const input = { quote: params.id, event: params.evento };
	const changes = await getQuoteChange(db, input, locals.user);
	if (null === changes) {
		error(404, 'Esa edición no existe');
	}
	return json(changes);
};
