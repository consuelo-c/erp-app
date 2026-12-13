import { error, fail } from '@sveltejs/kit';
import { getTodaysDate } from '$lib/datetime';
import { POLICIES } from '$lib/roles';
import { requireRole } from '$lib/server/actor';
import { addNoteAction, changeNoteAction } from '$lib/server/note-actions';
import { getDb } from '$lib/server/platform';
import type { SaveResult } from '$lib/server/result';
import { endEmployment, getEmployee, rehire, updateEmployee } from '$lib/server/services/employees';
import type { Actions, PageServerLoad, RequestEvent } from './$types';

export const load: PageServerLoad = async ({ locals, platform, params }) => {
	requireRole(locals.user, POLICIES.employees);
	const db = getDb(platform);
	const employee = await getEmployee(db, Number(params.id), locals.user);
	if (null === employee) {
		error(404, 'Ese empleado no existe');
	}
	return { employee, today: getTodaysDate() };
};

type Service = (db: D1Database, input: unknown, actor: App.Locals['user']) => Promise<SaveResult>;

async function submit(
	{ locals, platform, request, params }: RequestEvent,
	service: Service,
	from?: 'end' | 'rehire'
) {
	const db = getDb(platform);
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
	agregarNota: async (event) => {
		requireRole(event.locals.user, POLICIES.employees);
		return addNoteAction(event, { subject: 'EMPLOYEE', id: event.params.id });
	},
	cambiarNota: async (event) => {
		requireRole(event.locals.user, POLICIES.employees);
		return changeNoteAction(event);
	}
};
