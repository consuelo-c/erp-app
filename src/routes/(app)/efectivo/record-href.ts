import { resolve } from '$app/paths';
import { POLICIES } from '$lib/roles';
import { hasAnyRole, type Actor } from '$lib/server/actor';

/**
 * Where «Registrar entrega» opens: the one form, starting on `persona` and returning to their
 * statement when opened from it; null for a driver, who never receives entregas.
 */
export function getRecordHref(actor: Actor, persona?: number): string | null {
	if (!hasAnyRole(actor, POLICIES.receivesHandovers)) {
		return null;
	}
	const href = resolve('/(app)/efectivo/entrega');
	if (undefined === persona) {
		return href;
	}
	return `${href}?${new URLSearchParams({ de: String(persona), volver: String(persona) })}`;
}
