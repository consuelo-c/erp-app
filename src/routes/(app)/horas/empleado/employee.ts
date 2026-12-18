import { error, fail } from '@sveltejs/kit';
import type { Actions, Cookies } from '@sveltejs/kit';
import { getTodaysDate } from '#lib/datetime.ts';
import { POLICIES } from '#lib/roles.ts';
import { requireRole, type Actor } from '#lib/server/actor.ts';
import { rememberEmployee } from '#lib/server/chosen-employee.ts';
import { getDb } from '#lib/server/platform.ts';
import { listEmployees } from '#lib/server/services/employees.ts';
import {
	clearEmployeeDay,
	getEmployeeHours,
	saveEmployeePunch,
	type Hours
} from '#lib/server/services/timesheets.ts';

async function findHours(
	db: D1Database,
	input: Parameters<typeof getEmployeeHours>[1],
	actor: Actor
): Promise<Hours> {
	const hours = await getEmployeeHours(db, input, actor);
	if (null === hours) {
		error(404, 'Ese empleado no existe');
	}
	if ('missing' in hours) {
		error(404, 'Ese día no existe');
	}
	return hours;
}

type EmployeeHoursChoice = {
	cookies: Cookies;
	locals: App.Locals;
	employee: string | null;
	week: string | null;
	date: string | null;
};

export async function loadEmployeeHours({
	cookies,
	locals,
	employee,
	week,
	date
}: EmployeeHoursChoice) {
	requireRole(locals.user, POLICIES.everyonesHours);
	const db = getDb();
	const employees = await listEmployees(db, locals.user);
	const employeeId =
		rememberEmployee(employee, cookies) ?? locals.user.employeeId ?? employees[0]?.id ?? null;
	const today = getTodaysDate();
	const options = employees.map(({ id, fullName, position, isEmployed }) => ({
		id,
		fullName,
		position,
		isEmployed
	}));
	if (null === employeeId) {
		return { today, employees: options, hours: null };
	}
	const input = {
		employeeId,
		date: date ?? today,
		week
	};
	return { today, employees: options, hours: await findHours(db, input, locals.user) };
}

export const employeeActions: Actions = {
	marcar: async ({ locals, request }) => {
		requireRole(locals.user, POLICIES.everyonesHours);
		const db = getDb();
		const input = Object.fromEntries(await request.formData());
		const result = await saveEmployeePunch(db, input, locals.user);
		if (!result.ok) {
			return fail(400, { message: result.message, errors: result.errors });
		}
		return { saved: true };
	},
	borrar: async ({ locals, request }) => {
		requireRole(locals.user, POLICIES.everyonesHours);
		const db = getDb();
		const input = Object.fromEntries(await request.formData());
		const result = await clearEmployeeDay(db, input, locals.user);
		if (!result.ok) {
			return fail(400, { message: result.message, errors: result.errors });
		}
		return { cleared: true };
	}
};
