import { json } from '@sveltejs/kit';
import { POLICIES } from '$lib/roles';
import { requireRole } from '$lib/server/actor';
import { getDb } from '$lib/server/platform';
import { getProductsToReady } from '$lib/server/services/reports';
import type { RequestHandler } from './$types';

// Alistar's report as JSON, for the page's universal load: `?desde=` and `?hasta=`, as the page's.
export const GET: RequestHandler = async ({ locals, platform, url }) => {
	requireRole(locals.user, POLICIES.productsToReady);
	const input = { from: url.searchParams.get('desde'), to: url.searchParams.get('hasta') };
	return json(await getProductsToReady(getDb(platform), input, locals.user));
};
