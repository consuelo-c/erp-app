import { error } from '@sveltejs/kit';
import { POLICIES } from '#lib/roles.ts';
import { hasAnyRole, requireRole } from '#lib/server/actor.ts';
import { getDb } from '#lib/server/platform.ts';
import { getReceipt } from '#lib/server/services/cash.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, platform, url }) => {
	requireRole(locals.user, POLICIES.paymentReceipts);
	const db = getDb(platform);
	const receipt = await getReceipt(db, url.searchParams.get('movimiento'), locals.user);
	if (null === receipt) {
		error(404, 'Ese movimiento no existe');
	}
	return {
		receipt,
		opensCashBook: hasAnyRole(locals.user, POLICIES.cashBookLink)
	};
};
