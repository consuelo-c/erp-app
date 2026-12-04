import { error, fail, redirect } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import { POLICIES } from '$lib/roles';
import { hasAnyRole, requireRole } from '$lib/server/actor';
import { getDb } from '$lib/server/platform';
import { getContact, listContactLabels, updateContact } from '$lib/server/services/contacts';
import { addNote, changeNote } from '$lib/server/services/notes';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, platform, params }) => {
	requireRole(locals.user, POLICIES.contacts);
	const db = getDb(platform);
	const contact = await getContact(db, Number(params.id), locals.user);
	if (null === contact) {
		error(404, 'Ese contacto no existe');
	}
	const labels = await listContactLabels(db, locals.user);
	return {
		contact,
		canEditLockedFields: hasAnyRole(locals.user, POLICIES.lockedContactFields),
		labels
	};
};

// Named, not `default`: the screen's nota dialogs post to their own actions beside the form's.
export const actions: Actions = {
	guardar: async ({ locals, platform, request, params }) => {
		requireRole(locals.user, POLICIES.contacts);
		const db = getDb(platform);
		const formData = await request.formData();
		// Etiquetas are checkboxes: one entry per etiqueta picked. The id always comes from the URL.
		const values = { ...Object.fromEntries(formData), labels: formData.getAll('labels') };
		const result = await updateContact(db, { ...values, id: params.id }, locals.user);
		if (!result.ok) {
			return fail(400, { ...result, values });
		}
		redirect(303, `${resolve('/contactos')}?guardado`);
	},
	agregarNota: async ({ locals, params, platform, request }) => {
		requireRole(locals.user, POLICIES.contacts);
		const { text } = Object.fromEntries(await request.formData());
		const input = { subject: 'CONTACT', id: params.id, text };
		const result = await addNote(getDb(platform), input, locals.user);
		return result.ok
			? { noteAdded: true }
			: fail(400, { addNoteMessage: result.errors.text ?? result.message });
	},
	cambiarNota: async ({ locals, platform, request }) => {
		requireRole(locals.user, POLICIES.contacts);
		const { note_id, text } = Object.fromEntries(await request.formData());
		const result = await changeNote(getDb(platform), { noteId: note_id, text }, locals.user);
		return result.ok
			? { noteChanged: true }
			: fail(400, { changeNoteMessage: result.errors.text ?? result.message });
	}
};
