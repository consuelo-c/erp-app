import { settlementActions } from '../../../actions.ts';
import { loadSettlement } from '../../settlement.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ cookies, locals, params }) =>
	loadSettlement({ cookies, locals, employee: params.empleado, week: params.semana });

export const actions = settlementActions;
