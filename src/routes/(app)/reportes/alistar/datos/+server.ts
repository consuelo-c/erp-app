import { json } from '@sveltejs/kit';
import { POLICIES } from '#lib/roles.ts';
import { requireRole } from '#lib/server/actor.ts';
import { getDb } from '#lib/server/platform.ts';
import { getProductsToReady } from '#lib/server/services/reports.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ locals, platform, url }) => {
	requireRole(locals.user, POLICIES.productsToReady);
	const input = { from: url.searchParams.get('desde'), to: url.searchParams.get('hasta') };
	return json(await getProductsToReady(getDb(platform), input, locals.user));
};
