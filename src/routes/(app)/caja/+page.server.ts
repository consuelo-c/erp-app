import { redirect } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import { POLICIES } from '$lib/roles';
import { hasAnyRole, requireRole } from '$lib/server/actor';
import { rememberFilters } from '$lib/server/list-filters';
import { getDb } from '$lib/server/platform';
import { getCashBook } from '$lib/server/services/cash';
import type { PageServerLoad } from './$types';

// The filters live in the URL, so a filtered book can be shared and reloaded: `?desde=`, `?hasta=`
// (this month by default), `?texto=` and `?concepto=`, comma-separated as a profit-and-loss line
// opens the book on its concepts (old links repeat it).
export const load: PageServerLoad = async ({ cookies, locals, platform, url }) => {
	requireRole(locals.user, POLICIES.readsCashBook);
	const params = url.searchParams;
	// A movement used to open over the book: an old link opens its own page.
	const movementId = params.get('movimiento') ?? '';
	if (/^\d+$/.test(movementId)) {
		redirect(308, resolve('/(app)/caja/[id]', { id: movementId }));
	}
	rememberFilters('caja', url, cookies);
	const input = {
		from: params.get('desde'),
		to: params.get('hasta'),
		concepts: params.getAll('concepto'),
		text: params.get('texto')
	};
	return {
		book: await getCashBook(getDb(platform), input, locals.user),
		canRecord: hasAnyRole(locals.user, POLICIES.managesCash)
	};
};
