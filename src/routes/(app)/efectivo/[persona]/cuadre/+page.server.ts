import { error, fail, redirect } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import { POLICIES } from '#lib/roles.ts';
import { requireRole } from '#lib/server/actor.ts';
import { getDb } from '#lib/server/platform.ts';
import { getPersonWithTab, recordCount } from '#lib/server/services/cash-handovers.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params, platform }) => {
	requireRole(locals.user, POLICIES.countsCash);
	const person = await getPersonWithTab(getDb(platform), params.persona, locals.user);
	if (null === person) {
		error(404, 'Esa persona no tiene efectivo por entregar');
	}
	return { person };
};

export const actions: Actions = {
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
