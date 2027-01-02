// PROTOTYPE: throwaway loader for /efectivo/recibir (no mutation).
import { POLICIES } from '#lib/roles.ts';
import { requireRole } from '#lib/server/actor.ts';
import { getTodaysDate } from '#lib/datetime.ts';
import { getDb } from '#lib/server/platform.ts';
import { getCashStatement, getHandoverForm } from '#lib/server/services/cash-handovers.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, url }) => {
	requireRole(locals.user, POLICIES.receivesHandovers);
	const db = getDb();
	const base = await getHandoverForm(db, { employee_id: url.searchParams.get('de') }, locals.user);
	const statement = base.giver
		? await getCashStatement(db, { employee_id: base.giver.employeeId }, locals.user)
		: null;
	return {
		today: getTodaysDate(),
		...base,
		statement,
		picked: url.searchParams.has('de')
	};
};
