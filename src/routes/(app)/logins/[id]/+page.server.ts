import { fail, redirect } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import { POLICIES } from '#lib/roles.ts';
import { requireRole } from '#lib/server/actor.ts';
import { getDb } from '#lib/server/platform.ts';
import { deactivateLogin, reactivateLogin, updateRoles } from '#lib/server/services/logins.ts';
import type { Actions } from './$types';

export const actions: Actions = {
	roles: async ({ locals, platform, request, params }) => {
		requireRole(locals.user, POLICIES.logins);
		const db = getDb(platform);
		const roles = (await request.formData()).getAll('roles').map(String);
		const result = await updateRoles(db, { id: params.id, roles }, locals.user);
		if (!result.ok) {
			return fail(400, { message: result.message, errors: result.errors, roles });
		}
		redirect(303, `${resolve('/logins')}?aviso=actualizado`);
	},
	deactivate: async ({ locals, platform, params }) => {
		requireRole(locals.user, POLICIES.logins);
		const db = getDb(platform);
		const result = await deactivateLogin(db, { id: params.id }, locals.user);
		if (!result.ok) {
			return fail(400, { message: result.message });
		}
		redirect(303, `${resolve('/logins')}?aviso=desactivado`);
	},
	reactivate: async ({ locals, platform, params }) => {
		requireRole(locals.user, POLICIES.logins);
		const db = getDb(platform);
		const result = await reactivateLogin(db, { id: params.id }, locals.user);
		if (!result.ok) {
			return fail(400, { message: result.message });
		}
		redirect(303, `${resolve('/logins')}?aviso=reactivado`);
	}
};
