import { error } from '@sveltejs/kit';
import { POLICIES } from '$lib/roles';
import { hasAnyRole, requireRole } from '$lib/server/actor';
import { addNoteAction, changeNoteAction } from '$lib/server/note-actions';
import { getDb } from '$lib/server/platform';
import { getMovement } from '$lib/server/services/cash';
import type { Actions, PageServerLoad } from './$types';

// `?aviso=registrado` or `?aviso=editado`: the entry form or the edit form just saved it.
export const load: PageServerLoad = async ({ locals, params, platform }) => {
	requireRole(locals.user, POLICIES.readsCashBook);
	const movement = await getMovement(getDb(platform), params.id, locals.user);
	if (null === movement) {
		error(404, 'Ese movimiento no existe');
	}
	// A payroll payment's origin is its week in Nómina, which Sales doesn't open.
	return { movement, canOpenPayroll: hasAnyRole(locals.user, POLICIES.payroll) };
};

export const actions: Actions = {
	agregarNota: async (event) => {
		requireRole(event.locals.user, POLICIES.readsCashBook);
		return addNoteAction(event, { subject: 'CASH_MOVEMENT', id: event.params.id });
	},
	cambiarNota: async (event) => {
		requireRole(event.locals.user, POLICIES.readsCashBook);
		return changeNoteAction(event);
	}
};
