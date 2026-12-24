// PROTOTYPE, throwaway (#1230). Never merge to main.
/* eslint-disable -- throwaway prototype (#1230) */
import type { Role } from '#lib/roles.ts';

function stored(key: string, fallback: string) {
	return 'undefined' !== typeof localStorage ? (localStorage.getItem(key) ?? fallback) : fallback;
}

export const proto = $state({
	variant: stored('proto-1230-variant', '0'),
	roles: stored('proto-1230-roles', '')
});

export function setProto(variant: string, roles: string) {
	proto.variant = variant;
	proto.roles = roles;
	localStorage.setItem('proto-1230-variant', variant);
	localStorage.setItem('proto-1230-roles', roles);
}

export function protoRoles(real: readonly Role[]): readonly Role[] {
	return '' === proto.roles ? real : (proto.roles.split(',') as Role[]);
}
