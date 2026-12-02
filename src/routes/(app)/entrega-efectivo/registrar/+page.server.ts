import { fail, redirect } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import { getTodaysDate } from '$lib/datetime';
import { POLICIES } from '$lib/roles';
import { requireRole } from '$lib/server/actor';
import { getDb } from '$lib/server/platform';
import {
	getHandoverChoices,
	getPersonWithTab,
	recordHandover
} from '$lib/server/services/cash-handovers';
import { readHandoverPayload } from '../../efectivo/handover-payload';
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
	// Saved, the manager goes back where the form was opened: the statement it posts in `volver`
	// while it still opens (a gone login handed in everything, and it doesn't), else the table.
	default: async ({ locals, platform, request }) => {
		requireRole(locals.user, POLICIES.managesCash);
		const db = getDb(platform);
		const formData = await request.formData();
		const result = await recordHandover(db, readHandoverPayload(formData), locals.user);
		if (!result.ok) {
			return fail(400, { message: result.message, errors: result.errors });
		}
		const person = await getPersonWithTab(db, formData.get('volver'), locals.user);
		redirect(
			303,
			null === person
				? resolve('/(app)/entrega-efectivo')
				: resolve('/(app)/entrega-efectivo/[persona]', { persona: String(person.employeeId) })
		);
	}
};
