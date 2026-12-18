import { fail } from '@sveltejs/kit';
import { POLICIES } from '#lib/roles.ts';
import { requireRole } from '#lib/server/actor.ts';
import { getDb } from '#lib/server/platform.ts';
import { getHelp, updateHelp } from '#lib/server/services/settings.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
	requireRole(locals.user, POLICIES.settings);
	const db = getDb();
	const { text } = await getHelp(db, locals.user);
	return { text };
};

export const actions: Actions = {
	default: async ({ locals, request }) => {
		requireRole(locals.user, POLICIES.settings);
		const db = getDb();
		const values = Object.fromEntries(await request.formData());
		const result = await updateHelp(db, values, locals.user);
		return result.ok
			? { saved: true }
			: fail(400, { message: result.message, text: String(values.text ?? '') });
	}
};
