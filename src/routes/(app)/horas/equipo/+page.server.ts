import { loadTeamHours } from './team.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals }) => loadTeamHours({ locals, week: null });
