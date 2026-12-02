import { fail, redirect } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import { addDays, getTodaysDate, getWeekStart } from '$lib/datetime';
import { POLICIES } from '$lib/roles';
import { requireRole } from '$lib/server/actor';
import { getDb } from '$lib/server/platform';
import { listGivers, listReceivers, recordHandover } from '$lib/server/services/cash-handovers';
import type { Actions, PageServerLoad } from './$types';

// `?persona=` pre-selects «Entregó»: the person whose tab the manager was reading. «Recibió» starts
// on the manager or admin themselves, when they're on payroll.
export const load: PageServerLoad = async ({ locals, platform, url }) => {
	requireRole(locals.user, POLICIES.managesCash);
	const actor = locals.user;
	const db = getDb(platform);
	const [givers, receivers] = await Promise.all([listGivers(db, actor), listReceivers(db, actor)]);
	const isReceiver = receivers.some(({ employeeId }) => employeeId === actor.employeeId);
	return {
		today: getTodaysDate(),
		givers,
		receivers,
		defaultReceiver: isReceiver ? actor.employeeId : null,
		chosen: url.searchParams.get('persona')
	};
};

export const actions: Actions = {
	// Saved, the entregas list opens on the handover's week, where it's listed.
	default: async ({ locals, platform, request }) => {
		requireRole(locals.user, POLICIES.managesCash);
		const db = getDb(platform);
		const formData = await request.formData();
		const values = { ...Object.fromEntries(formData), deposits: formData.getAll('deposits') };
		const result = await recordHandover(db, values, locals.user);
		if (!result.ok) {
			return fail(400, { message: result.message, errors: result.errors });
		}
		const weekStart = getWeekStart(String(formData.get('handover_date')));
		const query = new URLSearchParams({ desde: weekStart, hasta: addDays(weekStart, 6) });
		redirect(303, `${resolve('/(app)/caja/entregas')}?${query}`);
	}
};
