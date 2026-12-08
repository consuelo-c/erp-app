import { error } from '@sveltejs/kit';
import { POLICIES } from '$lib/roles';
import { hasAnyRole, requireRole } from '$lib/server/actor';
import { addNoteAction, changeNoteAction } from '$lib/server/note-actions';
import { getDb } from '$lib/server/platform';
import { getMovement } from '$lib/server/services/cash';
import type { Actions, PageServerLoad, RequestEvent } from './$types';

// The movement the reader may read, or a 404: a hidden one (payroll, to Sales) looks missing.
async function readableMovement({ locals, params, platform }: Omit<RequestEvent, 'route'>) {
	requireRole(locals.user, POLICIES.readsCashBook);
	const movement = await getMovement(getDb(platform), params.id, locals.user);
	if (null === movement) {
		error(404, 'Ese movimiento no existe');
	}
	return { movement, actor: locals.user };
}

// `?aviso=registrado` or `?aviso=editado`: the entry form or the edit form just saved it.
export const load: PageServerLoad = async (event) => {
	const { movement, actor } = await readableMovement(event);
	// A payroll payment's origin is its week in Nómina, which Sales doesn't open.
	return { movement, canOpenPayroll: hasAnyRole(actor, POLICIES.payroll) };
};

// A nota follows the movement: written only where it's read.
export const actions: Actions = {
	agregarNota: async (event) => {
		await readableMovement(event);
		return addNoteAction(event, { subject: 'CASH_MOVEMENT', id: event.params.id });
	},
	cambiarNota: async (event) => {
		await readableMovement(event);
		return changeNoteAction(event);
	}
};
