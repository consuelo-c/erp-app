import { settlementActions } from '../actions.ts';
import { loadSettlement } from './settlement.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ cookies, locals }) =>
	loadSettlement({ cookies, locals, employee: null, week: null });

export const actions = settlementActions;
