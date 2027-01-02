import { fail, redirect } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import { getSafeVolver, readVolver } from '#lib/navigation.ts';
import { POLICIES } from '#lib/roles.ts';
import { requireRole } from '#lib/server/actor.ts';
import { getDb } from '#lib/server/platform.ts';
import {
	getCashStatement,
	getPersonWithTab,
	listPeopleWithTab,
	recordCount
} from '#lib/server/services/cash-handovers.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, url }) => {
	requireRole(locals.user, POLICIES.countsCash);
	const db = getDb();
	const chosen = url.searchParams.get('persona');
	const [people, person, statement] = await Promise.all([
		listPeopleWithTab(db, locals.user),
		getPersonWithTab(db, chosen, locals.user),
		getCashStatement(db, { employee_id: chosen }, locals.user)
	]);
	const volver = readVolver(url, '');
	return { people, person, statement, back: '' === volver ? null : volver };
};

export const actions: Actions = {
	default: async ({ locals, request }) => {
		requireRole(locals.user, POLICIES.countsCash);
		const formData = await request.formData();
		const result = await recordCount(getDb(), Object.fromEntries(formData), locals.user);
		if (!result.ok) {
			return fail(400, { message: result.message, errors: result.errors });
		}
		const saved = `${resolve('/(app)/efectivo')}?guardado=cuadre`;
		redirect(303, getSafeVolver(formData.get('volver')?.toString(), saved));
	}
};
