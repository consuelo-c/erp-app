import { error, fail, redirect } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import { getTodaysDate } from '$lib/datetime';
import { POLICIES } from '$lib/roles';
import { requireRole } from '$lib/server/actor';
import { getDb } from '$lib/server/platform';
import { editMovement, getMovement } from '$lib/server/services/cash';
import type { Actions, PageServerLoad } from './$types';

// `?movimiento=` names the movement whose typo is fixed in place, within what its locks allow.
export const load: PageServerLoad = async ({ locals, platform, url }) => {
	requireRole(locals.user, POLICIES.editsMovements);
	const movement = await getMovement(
		getDb(platform),
		url.searchParams.get('movimiento'),
		locals.user
	);
	if (null === movement) {
		error(404, 'Ese movimiento no existe');
	}
	if (null !== movement.allows.edit) {
		error(400, movement.allows.edit);
	}
	return { today: getTodaysDate(), movement };
};

export const actions: Actions = {
	// Saved, the movement's detail opens over the book, saying it was edited.
	default: async ({ locals, platform, request, url }) => {
		requireRole(locals.user, POLICIES.editsMovements);
		const id = url.searchParams.get('movimiento');
		const values = Object.fromEntries(await request.formData());
		const result = await editMovement(getDb(platform), { ...values, id }, locals.user);
		if (!result.ok) {
			return fail(400, { message: result.message, errors: result.errors });
		}
		const query = new URLSearchParams({ movimiento: String(result.id), aviso: 'editado' });
		redirect(303, `${resolve('/(app)/caja')}?${query}`);
	}
};
