import { fail } from '@sveltejs/kit';
import { POLICIES } from '#lib/roles.ts';
import { requireRole } from '#lib/server/actor.ts';
import { getDb } from '#lib/server/platform.ts';
import {
	getCashStatement,
	getPersonWithTab,
	listHoldingPeople
} from '#lib/server/services/cash-handovers.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, url }) => {
	requireRole(locals.user, POLICIES.countsCash);
	const db = getDb();
	const { people } = await listHoldingPeople(db, locals.user);
	const chosenId = url.searchParams.get('persona');
	const [person, statement] =
		null === chosenId
			? [null, null]
			: await Promise.all([
					getPersonWithTab(db, chosenId, locals.user),
					getCashStatement(db, { employee_id: chosenId }, locals.user)
				]);
	return { people, person, statement };
};

export const actions: Actions = {
	default: async ({ locals, request }) => {
		requireRole(locals.user, POLICIES.countsCash);
		const formData = await request.formData();
		const counted = String(formData.get('counted') ?? '');
		if ('' === counted.trim()) {
			return fail(400, { message: 'Escriba el efectivo contado', errors: { counted: 'Requerido' } });
		}
		return {
			stub: { employee: String(formData.get('persona')), counted, note: String(formData.get('note') ?? '') }
		};
	}
};
