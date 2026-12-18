import { json } from '@sveltejs/kit';
import { POLICIES } from '#lib/roles.ts';
import { requireRole } from '#lib/server/actor.ts';
import { getDb } from '#lib/server/platform.ts';
import { searchContactCandidates } from '#lib/server/services/employees.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ locals, platform, url }) => {
	requireRole(locals.user, POLICIES.employees);
	const db = getDb(platform);
	const search = url.searchParams.get('texto');
	return json(await searchContactCandidates(db, search, locals.user));
};
