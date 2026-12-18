import { error } from '@sveltejs/kit';
import { POLICIES } from '#lib/roles.ts';
import { requireRole } from '#lib/server/actor.ts';
import { getDb } from '#lib/server/platform.ts';
import { getLogin } from '#lib/server/services/logins.ts';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = async ({ locals, platform, params }) => {
	requireRole(locals.user, POLICIES.logins);
	const db = getDb(platform);
	const login = await getLogin(db, Number(params.id), locals.user);
	if (null === login) {
		error(404, 'Ese login no existe');
	}
	return { login };
};
