// PROTOTYPE for #1377: the token is the cuenta de cobro's id here; no real token yet.
import { error } from '@sveltejs/kit';
import { getDb } from '#lib/server/platform.ts';
import { getWhatsAppHref } from '#lib/server/services/public-orders.ts';
import { getReceivablePrintout } from '#lib/server/services/receivables.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params, url }) => {
	const db = getDb();
	const printout = await getReceivablePrintout(db, params.token, {
		username: 'prototype',
		employeeId: null,
		roles: ['ADMIN'],
		kind: 'system'
	});
	if (null === printout) {
		error(404, 'Esta cuenta de cobro ya no está disponible');
	}
	const text = `Hola. Tengo una duda con mi cuenta de cobro ${url.origin}${url.pathname}`;
	return { printout, whatsAppHref: await getWhatsAppHref(db, text) };
};
