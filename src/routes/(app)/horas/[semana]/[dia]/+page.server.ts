import { loadOwnHours, ownActions } from '../../own';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals, params }) =>
	loadOwnHours({ locals, week: params.semana, date: params.dia });

export const actions = ownActions;
