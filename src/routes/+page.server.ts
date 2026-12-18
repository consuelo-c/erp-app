import { redirect } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import { getDb } from '#lib/server/platform.ts';
import { getWhatsAppHref } from '#lib/server/services/public-orders.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
	if (null !== locals.user) {
		redirect(303, resolve('/(app)/despachos'));
	}
	const db = getDb();
	return {
		whatsAppHref: await getWhatsAppHref(db, 'Hola. Tengo una duda con mi pedido.')
	};
};
