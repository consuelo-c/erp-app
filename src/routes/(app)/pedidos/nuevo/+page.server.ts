import { fail, redirect } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import { POLICIES } from '#lib/roles.ts';
import { requireRole } from '#lib/server/actor.ts';
import { getDb } from '#lib/server/platform.ts';
import { convertQuote, getOrderFormOptions } from '#lib/server/services/orders.ts';
import { getQuoteConversion } from '#lib/server/services/quotes.ts';
import { readPostedJson } from '#lib/server/posted-json.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, platform, url }) => {
	requireRole(locals.user, POLICIES.orders);
	const db = getDb(platform);
	const quoteId = url.searchParams.get('cotizacion');
	if (null === quoteId) {
		return { refusal: 'Un pedido se crea al convertir una cotización.', quoteId: null };
	}
	const conversion = await getQuoteConversion(db, quoteId, locals.user);
	if (null === conversion) {
		return { refusal: 'Esa cotización no existe.', quoteId: null };
	}
	if (null !== conversion.allows.convert) {
		return { refusal: conversion.allows.convert, quoteId: conversion.quote.id };
	}
	const options = await getOrderFormOptions(db, locals.user);
	return { refusal: null, options, conversion };
};

export const actions: Actions = {
	default: async ({ locals, platform, request, url }) => {
		requireRole(locals.user, POLICIES.orders);
		const db = getDb(platform);
		const formData = await request.formData();
		const order = readPostedJson(formData, 'order');
		const force = '1' === formData.get('force');
		const quote = url.searchParams.get('cotizacion');
		const result = await convertQuote(db, { quote, order, force }, locals.user);
		if (!result.ok) {
			return fail(400, result);
		}
		redirect(303, `${resolve('/(app)/pedidos/[id]', { id: String(result.id) })}?guardado=nuevo`);
	}
};
