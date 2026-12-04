import { fail } from '@sveltejs/kit';
import { POLICIES } from '$lib/roles';
import { requireRole } from '$lib/server/actor';
import { getDb } from '$lib/server/platform';
import { reverseIncident } from '$lib/server/services/incidents';
import { addNote, changeNote } from '$lib/server/services/notes';
import { advanceOrder } from '$lib/server/services/orders';
import type { Actions } from './$types';

// Only the actions: the detail itself loads in the browser (+page.ts), so it opens with no network.
export const actions: Actions = {
	// The status button: the next operational status and an optional nota, open to every role.
	avanzar: async ({ locals, params, platform, request }) => {
		requireRole(locals.user, POLICIES.anyLogin);
		const db = getDb(platform);
		const { status, notes } = Object.fromEntries(await request.formData());
		const input = { id: params.id, status, notes };
		const result = await advanceOrder(db, input, locals.user);
		return result.ok ? { advanced: true } : fail(400, { advanceMessage: result.message });
	},
	// «Novedades»' reversal: its reporter until it's frozen, the manager on any. The service decides.
	revertir: async ({ locals, platform, request }) => {
		requireRole(locals.user, POLICIES.anyLogin);
		const db = getDb(platform);
		const { id, reason } = Object.fromEntries(await request.formData());
		const result = await reverseIncident(db, { id, reason }, locals.user);
		if (result.ok) {
			return { reversed: true };
		}
		return fail(400, { reverseMessage: result.errors.reason ?? result.message });
	},
	// Despachos opens every order for every role, so every role writes its notas here.
	agregarNota: async ({ locals, params, platform, request }) => {
		requireRole(locals.user, POLICIES.anyLogin);
		const { text } = Object.fromEntries(await request.formData());
		const input = { subject: 'ORDER', id: params.id, text };
		const result = await addNote(getDb(platform), input, locals.user);
		return result.ok
			? { noteAdded: true }
			: fail(400, { addNoteMessage: result.errors.text ?? result.message });
	},
	cambiarNota: async ({ locals, platform, request }) => {
		requireRole(locals.user, POLICIES.anyLogin);
		const { note_id, text } = Object.fromEntries(await request.formData());
		const result = await changeNote(getDb(platform), { noteId: note_id, text }, locals.user);
		return result.ok
			? { noteChanged: true }
			: fail(400, { changeNoteMessage: result.errors.text ?? result.message });
	}
};
