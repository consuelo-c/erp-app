import { loadTeamHours } from './team';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals }) => loadTeamHours({ locals, week: null });
