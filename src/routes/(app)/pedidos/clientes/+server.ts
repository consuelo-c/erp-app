import { json } from '@sveltejs/kit';
import { POLICIES } from '#lib/roles.ts';
import { requireRole } from '#lib/server/actor.ts';
import { getDb } from '#lib/server/platform.ts';
import { searchClients } from '#lib/server/services/contacts.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ locals, url }) => {
	requireRole(locals.user, POLICIES.orders);
	const db = getDb();
	return json(await searchClients(db, url.searchParams.get('texto'), locals.user));
};
