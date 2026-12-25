import { error, fail } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import { getSafeVolver } from '#lib/navigation.ts';
import { POLICIES } from '#lib/roles.ts';
import { requireRole } from '#lib/server/actor.ts';
import { addNoteAction, changeNoteAction } from '#lib/server/note-actions.ts';
import { getDb } from '#lib/server/platform.ts';
import { cancelQuote, getQuoteDetail, getQuotePublicToken } from '#lib/server/services/quotes.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params, url }) => {
	requireRole(locals.user, POLICIES.quotes);
	const db = getDb();
	const quote = await getQuoteDetail(db, params.id, locals.user);
	if (null === quote) {
		error(404, 'Esa cotización no existe');
	}
	return {
		volver: getSafeVolver(url.searchParams.get('volver'), resolve('/(app)/cotizaciones')),
		quote,
		publicToken: await getQuotePublicToken(db, quote.id, locals.user)
	};
};

export const actions: Actions = {
	cancelar: async ({ locals, params }) => {
		requireRole(locals.user, POLICIES.quotes);
		const result = await cancelQuote(getDb(), { id: params.id }, locals.user);
		if (result.ok) {
			return { cancelled: true };
		}
		return fail(400, { cancelMessage: result.message });
	},
	agregarNota: async (event) => {
		requireRole(event.locals.user, POLICIES.quotes);
		return addNoteAction(event, { subject: 'QUOTE', id: event.params.id });
	},
	cambiarNota: async (event) => {
		requireRole(event.locals.user, POLICIES.quotes);
		return changeNoteAction(event);
	}
};
