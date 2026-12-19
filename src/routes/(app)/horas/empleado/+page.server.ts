import { employeeActions, loadEmployeeHours } from './employee.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ cookies, locals }) =>
	loadEmployeeHours({ cookies, locals, employee: null, week: null, date: null });

export const actions = employeeActions;
