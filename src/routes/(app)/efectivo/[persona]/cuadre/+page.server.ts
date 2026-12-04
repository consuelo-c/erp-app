import { error, fail, redirect } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import { POLICIES } from '$lib/roles';
import { requireRole } from '$lib/server/actor';
import { getDb } from '$lib/server/platform';
import { getPersonWithTab, recordCount } from '$lib/server/services/cash-handovers';
import type { Actions, PageServerLoad } from './$types';

// «Cuadrar»: the drawer counts the person's cash; their envelope then starts again from it.
export const load: PageServerLoad = async ({ locals, params, platform }) => {
	requireRole(locals.user, POLICIES.countsCash);
	const person = await getPersonWithTab(getDb(platform), params.persona, locals.user);
	if (null === person) {
		error(404, 'Esa persona no tiene efectivo por entregar');
	}
	return { person };
};

export const actions: Actions = {
	// Saved, back on the person's page, which now opens on the cuadre.
	default: async ({ locals, params, platform, request }) => {
		requireRole(locals.user, POLICIES.countsCash);
		const formData = await request.formData();
		const input = { ...Object.fromEntries(formData), employee_id: params.persona };
		const result = await recordCount(getDb(platform), input, locals.user);
		if (!result.ok) {
			return fail(400, { message: result.message, errors: result.errors });
		}
		redirect(303, resolve('/(app)/efectivo/[persona]', { persona: params.persona }));
	}
};
