import { error, fail, redirect } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import { getSafeVolver } from '#lib/navigation.ts';
import { POLICIES } from '#lib/roles.ts';
import { hasAnyRole, requireRole } from '#lib/server/actor.ts';
import { addNoteAction, changeNoteAction } from '#lib/server/note-actions.ts';
import { getDb } from '#lib/server/platform.ts';
import { getContact, listContactLabels, updateContact } from '#lib/server/services/contacts.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params, url }) => {
	requireRole(locals.user, POLICIES.contacts);
	const db = getDb();
	const contact = await getContact(db, Number(params.id), locals.user);
	if (null === contact) {
		error(404, 'Ese contacto no existe');
	}
	const labels = await listContactLabels(db, locals.user);
	return {
		volver: getSafeVolver(url.searchParams.get('volver'), resolve('/(app)/contactos')),
		contact,
		canEditLockedFields: hasAnyRole(locals.user, POLICIES.lockedContactFields),
		labels
	};
};

export const actions: Actions = {
	guardar: async ({ locals, request, params }) => {
		requireRole(locals.user, POLICIES.contacts);
		const db = getDb();
		const formData = await request.formData();
		const values = { ...Object.fromEntries(formData), labels: formData.getAll('labels') };
		const result = await updateContact(db, { ...values, id: params.id }, locals.user);
		if (!result.ok) {
			return fail(400, { ...result, values });
		}
		redirect(303, `${resolve('/(app)/contactos')}?guardado`);
	},
	agregarNota: async (event) => {
		requireRole(event.locals.user, POLICIES.contacts);
		return addNoteAction(event, { subject: 'CONTACT', id: event.params.id });
	},
	cambiarNota: async (event) => {
		requireRole(event.locals.user, POLICIES.contacts);
		return changeNoteAction(event);
	}
};
