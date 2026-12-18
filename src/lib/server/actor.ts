import { error } from '@sveltejs/kit';
import { z } from 'zod';
import { ROLE_REFUSED } from '#lib/allows.ts';
import { holdsAnyRole, ROLES, type Role } from '#lib/roles.ts';

export type Actor = {
	username: string;
	employeeId: number | null;
	roles: Role[];
	kind: 'user' | 'system' | 'agent' | 'integration';
};

export const rolesSchema = z
	.array(z.enum(ROLES))
	.nonempty()
	.refine((roles) => new Set(roles).size === roles.length, 'Roles must not repeat');

export function hasRole(actor: Actor, role: Role): boolean {
	return actor.roles.includes(role);
}

export function hasAnyRole(actor: Actor, roles: readonly Role[]): boolean {
	return holdsAnyRole(actor.roles, roles);
}

export function requireRole(actor: Actor | null, roles: readonly Role[]): asserts actor is Actor {
	if (null === actor) {
		error(401, 'Inicia sesión para continuar');
	}
	if (!hasAnyRole(actor, roles)) {
		error(403, 'No tienes permiso para esta acción');
	}
}

export { ROLE_REFUSED };

export function refusedFor(
	actor: Actor,
	roles: readonly Role[],
	reason: string | null
): string | null {
	return hasAnyRole(actor, roles) ? reason : ROLE_REFUSED;
}
