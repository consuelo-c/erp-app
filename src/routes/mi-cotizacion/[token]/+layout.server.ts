import { getDb } from '#lib/server/platform.ts';
import { getWhatsAppHref } from '#lib/server/services/public-orders.ts';
import type { LayoutServerLoad } from './$types';

export const csr = false;

export const load: LayoutServerLoad = async ({ platform, url }) => {
	const db = getDb(platform);
	const text = `Hola. Tengo una duda con mi cotización ${url.origin}${url.pathname}`;
	return { whatsAppHref: await getWhatsAppHref(db, text) };
};
