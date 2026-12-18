import { error, fail, redirect } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import { getTodaysDate } from '#lib/datetime.ts';
import { POLICIES } from '#lib/roles.ts';
import { hasAnyRole, requireRole } from '#lib/server/actor.ts';
import { getDb } from '#lib/server/platform.ts';
import { clearOwnDay, getOwnHours, saveOwnPunch } from '#lib/server/services/timesheets.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, platform, url }) => {
	requireRole(locals.user, POLICIES.anyLogin);
	if (hasAnyRole(locals.user, POLICIES.everyonesHours)) {
		redirect(303, resolve('/(app)/horas/empleado'));
	}
	const db = getDb(platform);
	const today = getTodaysDate();
	const input = {
		date: url.searchParams.get('dia') ?? today,
		week: url.searchParams.get('semana')
	};
	const hours = await getOwnHours(db, input, locals.user);
	if (null !== hours && 'missing' in hours) {
		error(404, 'Ese día no existe');
	}
	return { today, hours };
};

export const actions: Actions = {
	marcar: async ({ locals, platform, request }) => {
		requireRole(locals.user, POLICIES.anyLogin);
		const db = getDb(platform);
		const input = Object.fromEntries(await request.formData());
		const result = await saveOwnPunch(db, input, locals.user);
		if (!result.ok) {
			return fail(400, { message: result.message, errors: result.errors });
		}
		return { saved: true };
	},
	borrar: async ({ locals, platform, request }) => {
		requireRole(locals.user, POLICIES.anyLogin);
		const db = getDb(platform);
		const input = Object.fromEntries(await request.formData());
		const result = await clearOwnDay(db, input, locals.user);
		if (!result.ok) {
			return fail(400, { message: result.message, errors: result.errors });
		}
		return { cleared: true };
	}
};
