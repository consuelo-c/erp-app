import { error, redirect } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import { formatLongDay } from '#lib/datetime.ts';
import { POLICIES } from '#lib/roles.ts';
import { hasAnyRole } from '#lib/server/actor.ts';
import { renderTerms } from '#lib/server/markdown.ts';
import { getDb } from '#lib/server/platform.ts';
import {
	type ExpiredQuote,
	findConvertedOrderToken,
	findQuoteIdByToken,
	getClientTerms,
	getPublicQuote,
	getWhatsAppHref
} from '#lib/server/services/public-orders.ts';
import type { PageServerLoad } from './$types';

async function failExpired(db: D1Database, quote: ExpiredQuote, link: string): Promise<never> {
	const text = `Hola. Quiero renovar la cotización #${quote.id} ${link}`;
	error(410, {
		message: `Esta cotización venció el ${formatLongDay(quote.validUntil)}`,
		renewHref: await getWhatsAppHref(db, text)
	});
}

export const load: PageServerLoad = async ({ locals, params, url }) => {
	const db = getDb();
	if (null !== locals.user && hasAnyRole(locals.user, POLICIES.quotes)) {
		const id = await findQuoteIdByToken(db, params.token);
		if (null !== id) {
			redirect(303, resolve('/(app)/cotizaciones/[id]', { id: String(id) }));
		}
	}
	const orderToken = await findConvertedOrderToken(db, params.token);
	if (null !== orderToken) {
		redirect(303, resolve('/mi-pedido/[token]', { token: orderToken }));
	}
	const quote = await getPublicQuote(db, params.token);
	if (null === quote) {
		error(404, 'Esta cotización ya no está disponible');
	}
	const link = `${url.origin}${url.pathname}`;
	if ('missing' in quote) {
		return failExpired(db, quote, link);
	}
	const [confirmHref, changesHref] = await Promise.all([
		getWhatsAppHref(db, `Hola. Quiero confirmar la cotización #${quote.id} ${link}`),
		getWhatsAppHref(db, `Hola. Quiero solicitar cambios en la cotización #${quote.id} ${link}`)
	]);
	const terms = renderTerms(await getClientTerms(db));
	return { quote, confirmHref, changesHref, terms };
};
