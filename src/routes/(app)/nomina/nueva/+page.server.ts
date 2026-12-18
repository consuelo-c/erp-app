import { settlementActions } from '../actions';
import { loadSettlement } from './settlement';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ cookies, locals }) =>
	loadSettlement({ cookies, locals, employee: null, week: null });

export const actions = settlementActions;
