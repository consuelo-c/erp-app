import { error } from '@sveltejs/kit';
import { POLICIES } from '$lib/roles';
import { hasAnyRole, requireRole } from '$lib/server/actor';
import { addNoteAction, changeNoteAction } from '$lib/server/note-actions';
import { getDb } from '$lib/server/platform';
import { getMovement } from '$lib/server/services/cash';
import type { Actions, PageServerLoad, RequestEvent } from './$types';

async function readableMovement({ locals, params, platform }: Omit<RequestEvent, 'route'>) {
	requireRole(locals.user, POLICIES.readsCashBook);
	const movement = await getMovement(getDb(platform), params.id, locals.user);
	if (null === movement) {
		error(404, 'Ese movimiento no existe');
	}
	return { movement, actor: locals.user };
}

export const load: PageServerLoad = async (event) => {
	const { movement, actor } = await readableMovement(event);
	return { movement, canOpenPayroll: hasAnyRole(actor, POLICIES.payroll) };
};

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
