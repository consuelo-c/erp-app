import { error, fail, redirect } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import { getTodaysDate } from '$lib/datetime';
import { POLICIES } from '$lib/roles';
import { requireRole, type Actor } from '$lib/server/actor';
import { getDb } from '$lib/server/platform';
import {
	getOffsetOriginal,
	recordMovement,
	recordOffset,
	type MovementDetail
} from '$lib/server/services/cash';
import { listPeopleWithTab } from '$lib/server/services/cash-handovers';
import type { Actions, PageServerLoad } from './$types';

async function findOriginal(
	db: D1Database,
	correctedId: string,
	actor: Actor
): Promise<MovementDetail & { paymentTotal: number }> {
	const original = await getOffsetOriginal(db, correctedId, actor);
	if (null === original) {
		error(404, 'Ese movimiento no existe');
	}
	if ('ok' in original) {
		error(400, original.message);
	}
	return original;
}

export const load: PageServerLoad = async ({ locals, platform, url }) => {
	requireRole(locals.user, POLICIES.managesCash);
	const db = getDb(platform);
	const correctedId = url.searchParams.get('corrige');
	return {
		today: getTodaysDate(),
		people: await listPeopleWithTab(db, locals.user),
		original: null === correctedId ? null : await findOriginal(db, correctedId, locals.user)
	};
};

export const actions: Actions = {
	default: async ({ locals, platform, request, url }) => {
		requireRole(locals.user, POLICIES.managesCash);
		const db = getDb(platform);
		const values = Object.fromEntries(await request.formData());
		const correctedId = url.searchParams.get('corrige');
		const result =
			null === correctedId
				? await recordMovement(db, values, locals.user)
				: await recordOffset(db, { ...values, reverses_id: correctedId }, locals.user);
		if (!result.ok) {
			return fail(400, { message: result.message, errors: result.errors });
		}
		redirect(303, `${resolve('/(app)/caja/[id]', { id: String(result.id) })}?aviso=registrado`);
	}
};
