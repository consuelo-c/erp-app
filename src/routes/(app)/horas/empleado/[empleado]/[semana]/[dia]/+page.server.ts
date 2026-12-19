import { employeeActions, loadEmployeeHours } from '../../../employee.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ cookies, locals, params }) =>
	loadEmployeeHours({
		cookies,
		locals,
		employee: params.empleado,
		week: params.semana,
		date: params.dia
	});

export const actions = employeeActions;
