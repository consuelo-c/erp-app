import { error } from '@sveltejs/kit';
import { z } from 'zod';
import { holdsAnyRole, ROLES, type Role } from '$lib/roles';

/** Who performs a write: a logged-in user, the seed, an AI agent or an external integration. */
export type Actor = {
	username: string;
	// Runtime only, for resource ownership: never written to events.
	employeeId: number | null;
	roles: Role[];
	kind: 'user' | 'system' | 'agent' | 'integration';
};

/** A login's `roles` column: non-empty, no duplicates, only real roles (clients have no login). */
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

/** Throws a 401 without an actor (no session), a 403 unless it holds at least one of `roles`. */
export function requireRole(actor: Actor | null, roles: readonly Role[]): asserts actor is Actor {
	if (null === actor) {
		error(401, 'Inicia sesión para continuar');
	}
	if (!hasAnyRole(actor, roles)) {
		error(403, 'No tienes permiso para esta acción');
	}
}

/** Why an action isn't offered to this actor, whatever the record's state. */
export const ROLE_REFUSED = 'Tu rol no permite hacerlo';

/**
 * An `allows` entry: `ROLE_REFUSED` unless the actor holds one of `roles`, else the record's own
 * `reason` (null when allowed). The writes check the role first with `requireRole`.
 */
export function refusedFor(
	actor: Actor,
	roles: readonly Role[],
	reason: string | null
): string | null {
	return hasAnyRole(actor, roles) ? reason : ROLE_REFUSED;
}
