import { error, fail, redirect } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import { POLICIES } from '#lib/roles.ts';
import { requireRole } from '#lib/server/actor.ts';
import { getDb } from '#lib/server/platform.ts';
import { getOrderRequote } from '#lib/server/services/orders.ts';
import {
	createQuote,
	getQuoteDuplicate,
	getQuoteFormOptions
} from '#lib/server/services/quotes.ts';
import { readPostedJson } from '#lib/server/posted-json.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, platform, url }) => {
	requireRole(locals.user, POLICIES.quotes);
	const db = getDb(platform);
	const options = await getQuoteFormOptions(db, locals.user);
	const from = url.searchParams.get('desde');
	const order = url.searchParams.get('pedido');
	if (null !== order) {
		const copy = await getOrderRequote(db, order, locals.user);
		if (null === copy) {
			error(404, 'Ese pedido no existe');
		}
		return { options, copy };
	}
	if (null === from) {
		return { options, copy: null };
	}
	const copy = await getQuoteDuplicate(db, from, locals.user);
	if (null === copy) {
		error(404, 'Esa cotización no existe');
	}
	return { options, copy };
};

export const actions: Actions = {
	default: async ({ locals, platform, request }) => {
		requireRole(locals.user, POLICIES.quotes);
		const db = getDb(platform);
		const quote = readPostedJson(await request.formData(), 'quote');
		const result = await createQuote(db, quote, locals.user);
		if (!result.ok) {
			return fail(400, result);
		}
		redirect(303, `${resolve('/(app)/cotizaciones/[id]', { id: String(result.id) })}?guardado`);
	}
};
