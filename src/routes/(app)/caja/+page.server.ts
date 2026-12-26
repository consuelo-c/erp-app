import { redirect } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import { POLICIES } from '#lib/roles.ts';
import { hasAnyRole, requireRole } from '#lib/server/actor.ts';
import { isRestored, restoreFilters, saveFilters } from '#lib/server/list-filters.ts';
import { getDb } from '#lib/server/platform.ts';
import { getCashBook } from '#lib/server/services/cash.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ cookies, locals, url }) => {
	requireRole(locals.user, POLICIES.readsCashBook);
	const params = url.searchParams;
	const movementId = params.get('movimiento') ?? '';
	if (/^\d+$/.test(movementId)) {
		redirect(308, resolve('/(app)/caja/[id]', { id: movementId }));
	}
	restoreFilters('caja', url, cookies);
	const input = {
		from: params.get('desde'),
		to: params.get('hasta'),
		concepts: params.getAll('concepto'),
		text: params.get('texto'),
		method: params.get('metodo'),
		page: params.get('pagina') ?? undefined
	};
	const book = await getCashBook(getDb(), input, locals.user);
	saveFilters('caja', url, cookies);
	return {
		book,
		canRecord: hasAnyRole(locals.user, POLICIES.managesCash),
		hasRestoredFilters: isRestored(url)
	};
};
