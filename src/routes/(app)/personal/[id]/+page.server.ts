import { error, fail } from '@sveltejs/kit';
import { getTodaysDate } from '#lib/datetime.ts';
import { holdsAnyRole, POLICIES } from '#lib/roles.ts';
import { requireRole } from '#lib/server/actor.ts';
import { addNoteAction, changeNoteAction } from '#lib/server/note-actions.ts';
import { getDb } from '#lib/server/platform.ts';
import type { SaveResult } from '#lib/server/result.ts';
import {
	endEmployment,
	getEmployee,
	rehire,
	updateEmployee
} from '#lib/server/services/employees.ts';
import { deactivateLogin } from '#lib/server/services/logins.ts';
import type { Actions, PageServerLoad, RequestEvent } from './$types';

export const load: PageServerLoad = async ({ locals, params }) => {
	requireRole(locals.user, POLICIES.employees);
	const db = getDb();
	const employee = await getEmployee(db, Number(params.id), locals.user);
	if (null === employee) {
		error(404, 'Ese empleado no existe');
	}
	const canManageLogins = holdsAnyRole(locals.user.roles, POLICIES.logins);
	const canDeactivateLogin =
		canManageLogins &&
		true === employee.login?.isActive &&
		employee.login.username !== locals.user.username;
	return { employee, today: getTodaysDate(), canManageLogins, canDeactivateLogin };
};

type Service = (db: D1Database, input: unknown, actor: App.Locals['user']) => Promise<SaveResult>;

async function submit(
	{ locals, request, params }: RequestEvent,
	service: Service,
	from?: 'end' | 'rehire'
) {
	const db = getDb();
	const values = Object.fromEntries(await request.formData());
	const result = await service(db, { ...values, id: params.id }, locals.user);
	return result.ok
		? null
		: fail(400, { message: result.message, errors: result.errors, values, from });
}

export const actions: Actions = {
	save: async (event) => {
		requireRole(event.locals.user, POLICIES.employees);
		return (await submit(event, updateEmployee)) ?? { saved: true };
	},
	end: (event) => {
		requireRole(event.locals.user, POLICIES.employees);
		return submit(event, endEmployment, 'end');
	},
	rehire: (event) => {
		requireRole(event.locals.user, POLICIES.employees);
		return submit(event, rehire, 'rehire');
	},
	deactivateLogin: async ({ locals, params }) => {
		requireRole(locals.user, POLICIES.logins);
		const db = getDb();
		const employee = await getEmployee(db, Number(params.id), locals.user);
		if (null === employee || null === employee.login) {
			return fail(400, { message: 'Este empleado no tiene login', from: 'login' });
		}
		const result = await deactivateLogin(db, { id: employee.login.id }, locals.user);
		return result.ok ? null : fail(400, { message: result.message, from: 'login' });
	},
	agregarNota: async (event) => {
		requireRole(event.locals.user, POLICIES.employees);
		return addNoteAction(event, { subject: 'EMPLOYEE', id: event.params.id });
	},
	cambiarNota: async (event) => {
		requireRole(event.locals.user, POLICIES.employees);
		return changeNoteAction(event);
	}
};
