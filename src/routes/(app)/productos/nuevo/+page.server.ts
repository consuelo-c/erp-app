import { fail, redirect } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import { POLICIES } from '#lib/roles.ts';
import { requireRole } from '#lib/server/actor.ts';
import { getDb } from '#lib/server/platform.ts';
import { createProduct, listVariantGroups } from '#lib/server/services/products.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, platform }) => {
	requireRole(locals.user, POLICIES.manageProducts);
	const db = getDb(platform);
	return { groups: await listVariantGroups(db, locals.user) };
};

export const actions: Actions = {
	default: async ({ locals, platform, request }) => {
		requireRole(locals.user, POLICIES.manageProducts);
		const db = getDb(platform);
		const values = Object.fromEntries(await request.formData());
		const result = await createProduct(db, values, locals.user);
		if (!result.ok) {
			return fail(400, { message: result.message, errors: result.errors, values });
		}
		redirect(303, `${resolve('/productos')}?guardado`);
	}
};
