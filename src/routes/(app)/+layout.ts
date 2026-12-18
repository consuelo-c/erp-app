import { resolve } from '$app/paths';
import { fetchJson } from '#lib/offline.ts';
import type { Role } from '#lib/roles.ts';
import type { LayoutLoad } from './$types';

export const load: LayoutLoad = async ({ fetch }) => {
	const session = await fetchJson<{ username: string; roles: Role[] }>(fetch, resolve('/sesion'));
	return { username: session?.username ?? null, roles: session?.roles ?? [] };
};
