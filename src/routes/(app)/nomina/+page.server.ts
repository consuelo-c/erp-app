import { error, fail } from '@sveltejs/kit';
import { getTodaysDate } from '$lib/datetime';
import { POLICIES } from '$lib/roles';
import { requireRole } from '$lib/server/actor';
import { rememberEmployee } from '$lib/server/chosen-employee';
import { addNoteAction, changeNoteAction } from '$lib/server/note-actions';
import { getDb } from '$lib/server/platform';
import { openWeek, recordPayment, saveDraft } from '$lib/server/services/payroll';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ cookies, locals, platform, url }) => {
	requireRole(locals.user, POLICIES.payroll);
	const db = getDb(platform);
	const input = {
		employeeId: url.searchParams.get('empleado'),
		preferredEmployeeId: rememberEmployee(url, cookies),
		week: url.searchParams.get('semana')
	};
	const week = await openWeek(db, input, locals.user);
	if (null === week) {
		error(404, 'Ese empleado no trabajó en este periodo');
	}
	return { today: getTodaysDate(), week };
};

type Write = typeof saveDraft;

function action(write: Write, done: Record<string, true>): Actions[string] {
	return async ({ locals, platform, request }) => {
		requireRole(locals.user, POLICIES.payroll);
		const db = getDb(platform);
		const values = Object.fromEntries(await request.formData());
		const result = await write(db, values, locals.user);
		return result.ok ? done : fail(400, { message: result.message, errors: result.errors, values });
	};
}

export const actions: Actions = {
	guardar: action(saveDraft, { saved: true }),
	pagar: action(recordPayment, { paid: true }),
	agregarNota: async (event) => {
		requireRole(event.locals.user, POLICIES.payroll);
		return addNoteAction(event, { subject: 'PAYROLL_RUN' });
	},
	cambiarNota: async (event) => {
		requireRole(event.locals.user, POLICIES.payroll);
		return changeNoteAction(event);
	}
};
