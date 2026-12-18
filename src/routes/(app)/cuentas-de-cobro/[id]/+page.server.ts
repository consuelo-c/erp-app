import { error } from '@sveltejs/kit';
import { POLICIES } from '#lib/roles.ts';
import { hasAnyRole, requireRole } from '#lib/server/actor.ts';
import { getDb } from '#lib/server/platform.ts';
import { getEnvelopeAfterPayment } from '#lib/server/services/payments.ts';
import { getReceivableDetail } from '#lib/server/services/receivables.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params, platform, url }) => {
	requireRole(locals.user, POLICIES.receivables);
	const db = getDb(platform);
	const receivable = await getReceivableDetail(db, params.id, locals.user);
	if (null === receivable) {
		error(404, 'Esa cuenta de cobro no existe');
	}
	const envelope = await getEnvelopeAfterPayment(
		db,
		{ order: receivable, movementId: url.searchParams.get('pago') },
		locals.user
	);
	return { receivable, readsCashBook: hasAnyRole(locals.user, POLICIES.readsCashBook), envelope };
};
