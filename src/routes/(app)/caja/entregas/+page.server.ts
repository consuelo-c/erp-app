import { POLICIES } from '$lib/roles';
import { requireRole } from '$lib/server/actor';
import { rememberFilters } from '$lib/server/list-filters';
import { getDb } from '$lib/server/platform';
import {
	listHandovers,
	listHoldingPeople,
	listPeopleWithTab,
	listReceivers
} from '$lib/server/services/cash-handovers';
import type { PageServerLoad } from './$types';

// Who holds what now, then every entrega in the range. The filters live in the URL, so a filtered
// list can be shared and reloaded: `?desde=`, `?hasta=` (this week by default), `?persona=` (who
// gave or received) and `?pagina=`, the page shown.
export const load: PageServerLoad = async ({ cookies, locals, platform, url }) => {
	requireRole(locals.user, POLICIES.managesCash);
	rememberFilters('entregas', url, cookies);
	const db = getDb(platform);
	const params = url.searchParams;
	const input = {
		from: params.get('desde'),
		to: params.get('hasta'),
		person: params.get('persona'),
		page: params.get('pagina') ?? undefined
	};
	const [holding, list, givers, receivers] = await Promise.all([
		listHoldingPeople(db, locals.user),
		listHandovers(db, input, locals.user),
		listPeopleWithTab(db, locals.user),
		listReceivers(db, locals.user)
	]);
	return { holding, ...list, people: choosablePeople([...givers, ...receivers]) };
};

// «Persona»: whoever can give or receive an entrega, once each, by name.
function choosablePeople(people: { employeeId: number; name: string }[]) {
	const byId = new Map(people.map(({ employeeId, name }) => [employeeId, { employeeId, name }]));
	return [...byId.values()].sort((first, second) => first.name.localeCompare(second.name, 'es'));
}
