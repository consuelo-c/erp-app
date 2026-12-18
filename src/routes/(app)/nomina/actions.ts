import { fail, redirect } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import { POLICIES } from '#lib/roles.ts';
import { requireRole } from '#lib/server/actor.ts';
import { addNoteAction, changeNoteAction } from '#lib/server/note-actions.ts';
import { getDb } from '#lib/server/platform.ts';
import { annulPayment, openWeek, saveDraft } from '#lib/server/services/payroll.ts';
import type { Actions } from '@sveltejs/kit';

const save: Actions[string] = async ({ locals, platform, request }) => {
	requireRole(locals.user, POLICIES.payroll);
	const db = getDb(platform);
	const values = Object.fromEntries(await request.formData());
	const result = await saveDraft(db, values, locals.user);
	if (!result.ok) {
		return fail(400, { message: result.message, errors: result.errors, values });
	}
	if (undefined === values.pagar) {
		return { saved: true };
	}
	const week = await openWeek(
		db,
		{ employeeId: values.employee_id, week: values.period_start },
		locals.user
	);
	const query = new URLSearchParams({ liquidacion: String(week?.draft?.runId) });
	redirect(303, `${resolve('/(app)/pagos')}?${query}`);
};

const annul: Actions[string] = async ({ locals, platform, request }) => {
	requireRole(locals.user, POLICIES.payroll);
	const { id, reason } = Object.fromEntries(await request.formData());
	const result = await annulPayment(getDb(platform), { liquidacion: id, reason }, locals.user);
	if (!result.ok) {
		return fail(400, { annulMessage: result.errors.reason ?? result.message });
	}
	return { annulled: true };
};

export const settlementActions: Actions = {
	guardar: save,
	anularPago: annul,
	agregarNota: async (event) => {
		requireRole(event.locals.user, POLICIES.payroll);
		return addNoteAction(event, { subject: 'PAYROLL_RUN' });
	},
	cambiarNota: async (event) => {
		requireRole(event.locals.user, POLICIES.payroll);
		return changeNoteAction(event);
	}
};
