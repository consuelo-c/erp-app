import { error, fail, redirect } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import { POLICIES } from '$lib/roles';
import { requireRole } from '$lib/server/actor';
import { addNoteAction, changeNoteAction } from '$lib/server/note-actions';
import { getDb } from '$lib/server/platform';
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
	agregarNota: async (event) => {
		requireRole(event.locals.user, POLICIES.manageProducts);
		return addNoteAction(event, { subject: 'PRODUCT', id: event.params.id });
	},
	cambiarNota: async (event) => {
		requireRole(event.locals.user, POLICIES.manageProducts);
		return changeNoteAction(event);
	}
};
