import type { Actor } from './actor';

export const NOT_FOUND = 'Ese login no existe';

export function findDeactivateProblem(
	login: { username: string; isActive: boolean } | null,
	actor: Actor
): string | null {
	if (null === login) {
		return NOT_FOUND;
	}
	if (login.username === actor.username) {
		return 'No puedes desactivar tu propio login';
	}
	if (!login.isActive) {
		return 'Este login ya está inactivo';
	}
	return null;
}
