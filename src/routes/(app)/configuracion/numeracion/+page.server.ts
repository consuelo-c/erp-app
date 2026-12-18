import { fail } from '@sveltejs/kit';
import { POLICIES } from '#lib/roles.ts';
import { requireRole } from '#lib/server/actor.ts';
import { getDb } from '#lib/server/platform.ts';
import { getNumbering, updateNumbering } from '#lib/server/services/numbering.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, platform }) => {
	requireRole(locals.user, POLICIES.numbering);
	return { numbering: await getNumbering(getDb(platform), locals.user) };
};

export const actions: Actions = {
	default: async ({ locals, platform, request }) => {
		requireRole(locals.user, POLICIES.numbering);
		const values = Object.fromEntries(await request.formData());
		const result = await updateNumbering(getDb(platform), values, locals.user);
		return result.ok
			? { saved: true }
			: fail(400, { message: result.message, errors: result.errors });
	}
};
