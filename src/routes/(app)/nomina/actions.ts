import { fail } from '@sveltejs/kit';
import { POLICIES } from '$lib/roles';
import { requireRole } from '$lib/server/actor';
import { addNoteAction, changeNoteAction } from '$lib/server/note-actions';
import { getDb } from '$lib/server/platform';
import { recordPayment, saveDraft } from '$lib/server/services/payroll';
import type { Actions } from '@sveltejs/kit';

type Write = typeof saveDraft;

function action(write: Write, done: Record<string, true>): Actions[string] {
	return async ({ locals, platform, request }) => {
		requireRole(locals.user, POLICIES.payroll);
		const db = getDb(platform);
		const values = Object.fromEntries(await request.formData());
		const result = await write(db, values, locals.user);
		return result.ok ? done : fail(400, { message: result.message, errors: result.errors, values });
	};
}

export const settlementActions: Actions = {
	guardar: action(saveDraft, { saved: true }),
	pagar: action(recordPayment, { paid: true }),
	agregarNota: async (event) => {
		requireRole(event.locals.user, POLICIES.payroll);
		return addNoteAction(event, { subject: 'PAYROLL_RUN' });
	},
	cambiarNota: async (event) => {
		requireRole(event.locals.user, POLICIES.payroll);
		return changeNoteAction(event);
	}
};
