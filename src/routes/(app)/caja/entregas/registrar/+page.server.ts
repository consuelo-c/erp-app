import { fail, redirect } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import { getTodaysDate } from '$lib/datetime';
import { POLICIES } from '$lib/roles';
import { requireRole } from '$lib/server/actor';
import { getDb } from '$lib/server/platform';
import {
	getHandoverChoices,
	handoverListWeek,
	recordHandover
} from '$lib/server/services/cash-handovers';
import { readHandoverPayload } from '../../../efectivo/handover-payload';
import type { Actions, PageServerLoad } from './$types';

// `?persona=` pre-selects «Entregó»: the person whose tab the manager was reading.
export const load: PageServerLoad = async ({ locals, platform, url }) => {
	requireRole(locals.user, POLICIES.managesCash);
	return {
		today: getTodaysDate(),
		...(await getHandoverChoices(getDb(platform), locals.user)),
		chosen: url.searchParams.get('persona')
	};
};

export const actions: Actions = {
	// Saved, the entregas list opens on the handover's week, where it's listed.
	default: async ({ locals, platform, request }) => {
		requireRole(locals.user, POLICIES.managesCash);
		const formData = await request.formData();
		const result = await recordHandover(
			getDb(platform),
			readHandoverPayload(formData),
			locals.user
		);
		if (!result.ok) {
			return fail(400, { message: result.message, errors: result.errors });
		}
		const week = handoverListWeek(String(formData.get('handover_date')));
		const query = new URLSearchParams({ desde: week.from, hasta: week.to });
		redirect(303, `${resolve('/(app)/caja/entregas')}?${query}`);
	}
};
