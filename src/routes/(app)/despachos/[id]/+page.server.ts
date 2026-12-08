import { fail } from '@sveltejs/kit';
import { POLICIES } from '$lib/roles';
import { requireRole } from '$lib/server/actor';
import { addNoteAction, changeNoteAction } from '$lib/server/note-actions';
import { getDb } from '$lib/server/platform';
import { reverseIncident } from '$lib/server/services/incidents';
import { advanceOrder } from '$lib/server/services/orders';
import type { Actions } from './$types';

export const actions: Actions = {
	avanzar: async ({ locals, params, platform, request }) => {
		requireRole(locals.user, POLICIES.anyLogin);
		const db = getDb(platform);
		const { status, notes } = Object.fromEntries(await request.formData());
		const input = { id: params.id, status, notes };
		const result = await advanceOrder(db, input, locals.user);
		return result.ok ? { advanced: true } : fail(400, { advanceMessage: result.message });
	},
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
	agregarNota: async (event) => {
		requireRole(event.locals.user, POLICIES.anyLogin);
		return addNoteAction(event, { subject: 'ORDER', id: event.params.id });
	},
	cambiarNota: async (event) => {
		requireRole(event.locals.user, POLICIES.anyLogin);
		return changeNoteAction(event);
	}
};
