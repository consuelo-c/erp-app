import { fail, redirect } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import { getTodaysDate } from '#lib/datetime.ts';
import { POLICIES } from '#lib/roles.ts';
import { requireRole } from '#lib/server/actor.ts';
import { getDb } from '#lib/server/platform.ts';
import {
	getHandoverForm,
	getPersonWithTab,
	recordHandover
} from '#lib/server/services/cash-handovers.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, platform, url }) => {
	requireRole(locals.user, POLICIES.receivesHandovers);
	const input = {
		employee_id: url.searchParams.get('de'),
		back: url.searchParams.get('volver')
	};
	return {
		today: getTodaysDate(),
		...(await getHandoverForm(getDb(platform), input, locals.user))
	};
};

export const actions: Actions = {
	default: async ({ locals, platform, request }) => {
		requireRole(locals.user, POLICIES.receivesHandovers);
		const db = getDb(platform);
		const formData = await request.formData();
		const result = await recordHandover(db, Object.fromEntries(formData), locals.user);
		if (!result.ok) {
			return fail(400, { message: result.message, errors: result.errors });
		}
		const person = await getPersonWithTab(db, formData.get('volver'), locals.user);
		redirect(
			303,
			null === person
				? resolve('/(app)/efectivo')
				: resolve('/(app)/efectivo/[persona]', { persona: String(person.employeeId) })
		);
	}
};
