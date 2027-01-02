import { error, fail, redirect } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import { POLICIES } from '#lib/roles.ts';
import { hasAnyRole, requireRole } from '#lib/server/actor.ts';
import { addNoteAction, changeNoteAction } from '#lib/server/note-actions.ts';
import { getDb } from '#lib/server/platform.ts';
import { getProduct, listVariantGroups, updateProduct } from '#lib/server/services/products.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params }) => {
	requireRole(locals.user, POLICIES.products);
	const db = getDb();
	const canEdit = hasAnyRole(locals.user, POLICIES.manageProducts);
	const [product, groups] = await Promise.all([
		getProduct(db, Number(params.id), locals.user),
		canEdit ? listVariantGroups(db, locals.user) : []
	]);
	if (null === product) {
		error(404, 'Ese producto no existe');
	}
	return { product, groups, canEdit };
};

export const actions: Actions = {
	guardar: async ({ locals, request, params }) => {
		requireRole(locals.user, POLICIES.manageProducts);
		const db = getDb();
		const values = Object.fromEntries(await request.formData());
		const result = await updateProduct(db, { ...values, id: params.id }, locals.user);
		if (!result.ok) {
			return fail(400, { message: result.message, errors: result.errors, values });
		}
		redirect(303, `${resolve('/(app)/productos')}?guardado`);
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
