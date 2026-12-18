import { loadTeamHours } from '../team';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals, params }) =>
	loadTeamHours({ locals, week: params.semana });
