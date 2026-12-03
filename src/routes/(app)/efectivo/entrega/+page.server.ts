import { fail, redirect } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import { getTodaysDate } from '$lib/datetime';
import { POLICIES } from '$lib/roles';
import { hasAnyRole, requireRole } from '$lib/server/actor';
import { getDb } from '$lib/server/platform';
import {
	getHandoverChoices,
	getPersonWithTab,
	listGivers,
	recordHandover
} from '$lib/server/services/cash-handovers';
import { readHandoverPayload } from '../handover-payload';
import type { Actions, PageServerLoad } from './$types';

// «Registrar entrega»: a manager or admin picks De and A; a Sales rep receives her own, so A isn't
// asked. `?de=` starts De on a person; `?volver=` is the statement the form was opened from.
export const load: PageServerLoad = async ({ locals, platform, url }) => {
	requireRole(locals.user, POLICIES.receivesHandovers);
	const db = getDb(platform);
	const choices = hasAnyRole(locals.user, POLICIES.managesCash)
		? await getHandoverChoices(db, locals.user)
		: { givers: await listGivers(db, locals.user) };
	const back = url.searchParams.get('volver');
	return {
		today: getTodaysDate(),
		...choices,
		chosen: url.searchParams.get('de'),
		back: null !== back && /^\d+$/.test(back) ? back : null
	};
};

export const actions: Actions = {
	// Saved, back where the form was opened: the statement it posts in `volver` while it still opens
	// (a gone login handed in everything, and it doesn't), else the table.
	default: async ({ locals, platform, request }) => {
		requireRole(locals.user, POLICIES.receivesHandovers);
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
				? resolve('/(app)/efectivo')
				: resolve('/(app)/efectivo/[persona]', { persona: String(person.employeeId) })
		);
	}
};
