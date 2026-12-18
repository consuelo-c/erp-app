import { fail, redirect } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import { POLICIES } from '#lib/roles.ts';
import { requireRole } from '#lib/server/actor.ts';
import { getDb } from '#lib/server/platform.ts';
import { readPostedJson } from '#lib/server/posted-json.ts';
import {
	getSuggestedProducts,
	getUnitsOnRent,
	listCountableProducts,
	submitCount
} from '#lib/server/services/inventory.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, platform }) => {
	requireRole(locals.user, POLICIES.inventoryCount);
	const db = getDb(platform);
	const [suggested, products, onRent] = await Promise.all([
		getSuggestedProducts(db, locals.user),
		listCountableProducts(db, locals.user),
		getUnitsOnRent(db, locals.user)
	]);
	return {
		suggested,
		products,
		onRent
	};
};

export const actions: Actions = {
	enviar: async ({ locals, platform, request }) => {
		requireRole(locals.user, POLICIES.inventoryCount);
		const db = getDb(platform);
		const items = readPostedJson(await request.formData(), 'items');
		const result = await submitCount(db, { items }, locals.user);
		if (!result.ok) {
			return fail(400, result);
		}
		redirect(303, resolve('/(app)/inventario/[id]', { id: String(result.id) }));
	}
};
