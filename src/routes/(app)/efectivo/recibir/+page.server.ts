import { fail, redirect } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import { getTodaysDate } from '#lib/datetime.ts';
import { getSafeVolver, readVolver } from '#lib/navigation.ts';
import { POLICIES } from '#lib/roles.ts';
import { requireRole } from '#lib/server/actor.ts';
import { getDb } from '#lib/server/platform.ts';
import { getHandoverForm, recordHandover } from '#lib/server/services/cash-handovers.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, url }) => {
	requireRole(locals.user, POLICIES.receivesHandovers);
	const form = await getHandoverForm(
		getDb(),
		{ employee_id: url.searchParams.get('de') },
		locals.user
	);
	const volver = readVolver(url, '');
	return {
		today: getTodaysDate(),
		...form,
		back: '' === volver ? null : volver
	};
};

export const actions: Actions = {
	default: async ({ locals, request }) => {
		requireRole(locals.user, POLICIES.receivesHandovers);
		const formData = await request.formData();
		const result = await recordHandover(getDb(), Object.fromEntries(formData), locals.user);
		if (!result.ok) {
			return fail(400, { message: result.message, errors: result.errors });
		}
		const saved = `${resolve('/(app)/efectivo')}?guardado=entrega`;
		redirect(303, getSafeVolver(formData.get('volver')?.toString(), saved));
	}
};
