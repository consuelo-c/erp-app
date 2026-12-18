import { loadOwnHours, ownActions } from './own';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals }) =>
	loadOwnHours({ locals, week: null, date: null });

export const actions = ownActions;
