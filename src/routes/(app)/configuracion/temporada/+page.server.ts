import { fail } from '@sveltejs/kit';
import { POLICIES } from '#lib/roles.ts';
import { requireRole } from '#lib/server/actor.ts';
import { getDb } from '#lib/server/platform.ts';
import { getVacationSeasons, updateVacationSeasons } from '#lib/server/services/settings.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, platform }) => {
	requireRole(locals.user, POLICIES.settings);
	return { seasons: await getVacationSeasons(getDb(platform), locals.user) };
};

export const actions: Actions = {
	guardar: async ({ locals, platform, request }) => {
		requireRole(locals.user, POLICIES.settings);
		const values = Object.fromEntries(await request.formData());
		const result = await updateVacationSeasons(getDb(platform), values, locals.user);
		return result.ok
			? { saved: true }
			: fail(400, { message: result.message, errors: result.errors });
	}
};
