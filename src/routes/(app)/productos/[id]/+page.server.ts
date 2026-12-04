import { error, fail, redirect } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import { POLICIES } from '$lib/roles';
import { requireRole } from '$lib/server/actor';
import { getDb } from '$lib/server/platform';
import { addNote, changeNote } from '$lib/server/services/notes';
import { getProduct, listVariantGroups, updateProduct } from '$lib/server/services/products';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, platform, params }) => {
	requireRole(locals.user, POLICIES.manageProducts);
	const db = getDb(platform);
	const [product, groups] = await Promise.all([
		getProduct(db, Number(params.id), locals.user),
		listVariantGroups(db, locals.user)
	]);
	if (null === product) {
		error(404, 'Ese producto no existe');
	}
	return { product, groups };
};

// Named, not `default`: the screen's nota dialogs post to their own actions beside the form's.
export const actions: Actions = {
	guardar: async ({ locals, platform, request, params }) => {
		requireRole(locals.user, POLICIES.manageProducts);
		const db = getDb(platform);
		const values = Object.fromEntries(await request.formData());
		// The id always comes from the URL.
		const result = await updateProduct(db, { ...values, id: params.id }, locals.user);
		if (!result.ok) {
			return fail(400, { message: result.message, errors: result.errors, values });
		}
		redirect(303, `${resolve('/productos')}?guardado`);
	},
	agregarNota: async ({ locals, params, platform, request }) => {
		requireRole(locals.user, POLICIES.manageProducts);
		const { text } = Object.fromEntries(await request.formData());
		const input = { subject: 'PRODUCT', id: params.id, text };
		const result = await addNote(getDb(platform), input, locals.user);
		return result.ok
			? { noteAdded: true }
			: fail(400, { addNoteMessage: result.errors.text ?? result.message });
	},
	cambiarNota: async ({ locals, platform, request }) => {
		requireRole(locals.user, POLICIES.manageProducts);
		const { note_id, text } = Object.fromEntries(await request.formData());
		const result = await changeNote(getDb(platform), { noteId: note_id, text }, locals.user);
		return result.ok
			? { noteChanged: true }
			: fail(400, { changeNoteMessage: result.errors.text ?? result.message });
	}
};
