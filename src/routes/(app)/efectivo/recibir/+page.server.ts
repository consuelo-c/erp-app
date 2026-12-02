import { fail, redirect } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import { getTodaysDate } from '$lib/datetime';
import { POLICIES } from '$lib/roles';
import { requireRole } from '$lib/server/actor';
import { getDb } from '$lib/server/platform';
import { listGivers, recordHandover } from '$lib/server/services/cash-handovers';
import { readHandoverPayload } from '../handover-payload';
import type { Actions, PageServerLoad } from './$types';

// A Sales rep's «Recibir entrega»: she is the receiver, so «Recibió» isn't asked.
export const load: PageServerLoad = async ({ locals, platform }) => {
	requireRole(locals.user, POLICIES.receivesHandovers);
	return { today: getTodaysDate(), givers: await listGivers(getDb(platform), locals.user) };
};

export const actions: Actions = {
	// Saved, her own tab opens on the entrega's day, where it's listed.
	default: async ({ locals, platform, request }) => {
		requireRole(locals.user, POLICIES.receivesHandovers);
		const formData = await request.formData();
		const result = await recordHandover(
			getDb(platform),
			readHandoverPayload(formData),
			locals.user
		);
		if (!result.ok) {
			return fail(400, { message: result.message, errors: result.errors });
		}
		const day = String(formData.get('handover_date'));
		redirect(
			303,
			`${resolve('/(app)/efectivo')}?${new URLSearchParams({ desde: day, hasta: day })}`
		);
	}
};
