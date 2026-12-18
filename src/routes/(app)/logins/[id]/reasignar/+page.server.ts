import { fail, redirect } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import { POLICIES } from '#lib/roles.ts';
import { requireRole } from '#lib/server/actor.ts';
import { getDb, getEnv } from '#lib/server/platform.ts';
import { listEmployeesWithoutLogin, reassignLogin } from '#lib/server/services/logins.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, platform }) => {
	requireRole(locals.user, POLICIES.logins);
	const db = getDb(platform);
	return { employees: await listEmployeesWithoutLogin(db, locals.user) };
};

export const actions: Actions = {
	default: async ({ locals, platform, request, params }) => {
		requireRole(locals.user, POLICIES.logins);
		const { DB, PASSWORD_PEPPER } = getEnv(platform);
		const formData = await request.formData();
		const input = {
			id: params.id,
			employee_id: formData.get('employee_id'),
			password: formData.get('password')
		};
		const env = { db: DB, pepper: PASSWORD_PEPPER };
		const result = await reassignLogin(env, input, locals.user);
		if (!result.ok) {
			return fail(400, { message: result.message, errors: result.errors });
		}
		redirect(303, `${resolve('/logins')}?aviso=reasignado`);
	}
};
