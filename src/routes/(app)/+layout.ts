import { resolve } from '$app/paths';
import { fetchJson } from '$lib/offline';
import type { Role } from '$lib/roles';
import type { LayoutLoad } from './$types';

// Universal, not a server load, so Despachos opens with no network: offline the shell draws with no
// username, and a server load would send it to the root error page instead.
export const load: LayoutLoad = async ({ fetch }) => {
	const session = await fetchJson<{ username: string; roles: Role[] }>(fetch, resolve('/sesion'));
	return { username: session?.username ?? null, roles: session?.roles ?? [] };
};
