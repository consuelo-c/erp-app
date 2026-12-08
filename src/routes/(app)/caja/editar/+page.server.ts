import { error, fail, redirect } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import { getTodaysDate } from '$lib/datetime';
import { POLICIES } from '$lib/roles';
import { requireRole } from '$lib/server/actor';
import { getDb } from '$lib/server/platform';
import { editMovement, getMovement } from '$lib/server/services/cash';
import type { Actions, PageServerLoad } from './$types';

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
	default: async ({ locals, platform, request, url }) => {
		requireRole(locals.user, POLICIES.editsMovements);
		const id = url.searchParams.get('movimiento');
		const values = Object.fromEntries(await request.formData());
		const result = await editMovement(getDb(platform), { ...values, id }, locals.user);
		if (!result.ok) {
			return fail(400, { message: result.message, errors: result.errors });
		}
		redirect(303, `${resolve('/(app)/caja/[id]', { id: String(result.id) })}?aviso=editado`);
	}
};
