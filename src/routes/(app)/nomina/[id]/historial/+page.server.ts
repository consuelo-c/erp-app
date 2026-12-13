import { error } from '@sveltejs/kit';
import { POLICIES } from '$lib/roles';
import { requireRole } from '$lib/server/actor';
import { getDb } from '$lib/server/platform';
import { getRunTimeline } from '$lib/server/services/payroll';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params, platform }) => {
	requireRole(locals.user, POLICIES.payroll);
	const entries = await getRunTimeline(getDb(platform), params.id, locals.user);
	if (null === entries) {
		error(404, 'Esa liquidación no existe');
	}
	return { runId: Number(params.id), entries };
};
