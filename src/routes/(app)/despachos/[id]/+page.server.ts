import { fail } from '@sveltejs/kit';
import { POLICIES } from '#lib/roles.ts';
import { requireRole } from '#lib/server/actor.ts';
import { addNoteAction, changeNoteAction } from '#lib/server/note-actions.ts';
import { getDb } from '#lib/server/platform.ts';
import { advanceOrder } from '#lib/server/services/orders.ts';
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
	agregarNota: async (event) => {
		requireRole(event.locals.user, POLICIES.anyLogin);
		return addNoteAction(event, { subject: 'ORDER', id: event.params.id });
	},
	cambiarNota: async (event) => {
		requireRole(event.locals.user, POLICIES.anyLogin);
		return changeNoteAction(event);
	}
};
