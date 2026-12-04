import { error, fail } from '@sveltejs/kit';
import { POLICIES } from '$lib/roles';
import { requireRole } from '$lib/server/actor';
import { getDb } from '$lib/server/platform';
import { addNote, changeNote } from '$lib/server/services/notes';
import { getQuoteDetail, getQuotePublicToken } from '$lib/server/services/quotes';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params, platform }) => {
	requireRole(locals.user, POLICIES.quotes);
	const db = getDb(platform);
	const quote = await getQuoteDetail(db, params.id, locals.user);
	if (null === quote) {
		error(404, 'Esa cotización no existe');
	}
	return { quote, publicToken: await getQuotePublicToken(db, quote.id, locals.user) };
};

export const actions: Actions = {
	// In any state, expired and converted included: only a missing quote refuses a nota.
	agregarNota: async ({ locals, params, platform, request }) => {
		requireRole(locals.user, POLICIES.quotes);
		const { text } = Object.fromEntries(await request.formData());
		const input = { subject: 'QUOTE', id: params.id, text };
		const result = await addNote(getDb(platform), input, locals.user);
		return result.ok
			? { noteAdded: true }
			: fail(400, { addNoteMessage: result.errors.text ?? result.message });
	},
	cambiarNota: async ({ locals, platform, request }) => {
		requireRole(locals.user, POLICIES.quotes);
		const { note_id, text } = Object.fromEntries(await request.formData());
		const result = await changeNote(getDb(platform), { noteId: note_id, text }, locals.user);
		return result.ok
			? { noteChanged: true }
			: fail(400, { changeNoteMessage: result.errors.text ?? result.message });
	}
};
