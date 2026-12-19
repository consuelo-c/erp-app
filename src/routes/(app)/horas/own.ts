import { error, fail, redirect } from '@sveltejs/kit';
import type { Actions } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import { getTodaysDate } from '#lib/datetime.ts';
import { POLICIES } from '#lib/roles.ts';
import { hasAnyRole, requireRole } from '#lib/server/actor.ts';
import { getDb } from '#lib/server/platform.ts';
import { clearOwnDay, getOwnHours, saveOwnPunch } from '#lib/server/services/timesheets.ts';

type OwnHoursChoice = { locals: App.Locals; week: string | null; date: string | null };

export async function loadOwnHours({ locals, week, date }: OwnHoursChoice) {
	requireRole(locals.user, POLICIES.anyLogin);
	if (hasAnyRole(locals.user, POLICIES.everyonesHours)) {
		redirect(303, resolve('/(app)/horas/empleado'));
	}
	const db = getDb();
	const today = getTodaysDate();
	const input = { date: date ?? today, week };
	const hours = await getOwnHours(db, input, locals.user);
	if (null !== hours && 'missing' in hours) {
		error(404, 'Ese día no existe');
	}
	return { today, hours };
}

export const ownActions: Actions = {
	marcar: async ({ locals, request }) => {
		requireRole(locals.user, POLICIES.anyLogin);
		const db = getDb();
		const input = Object.fromEntries(await request.formData());
		const result = await saveOwnPunch(db, input, locals.user);
		if (!result.ok) {
			return fail(400, { message: result.message, errors: result.errors });
		}
		return { saved: true };
	},
	borrar: async ({ locals, request }) => {
		requireRole(locals.user, POLICIES.anyLogin);
		const db = getDb();
		const input = Object.fromEntries(await request.formData());
		const result = await clearOwnDay(db, input, locals.user);
		if (!result.ok) {
			return fail(400, { message: result.message, errors: result.errors });
		}
		return { cleared: true };
	}
};
