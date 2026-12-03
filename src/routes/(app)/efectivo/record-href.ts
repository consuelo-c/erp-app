import { resolve } from '$app/paths';
import { POLICIES } from '$lib/roles';
import { hasAnyRole, type Actor } from '$lib/server/actor';

/**
 * Where «Registrar entrega» opens for the actor, until the one form lands: the drawer's form, with
 * `persona` as «Entregó», or a Sales rep's; null for a driver, who never receives entregas.
 */
export function getRecordHref(actor: Actor, persona?: number): string | null {
	if (hasAnyRole(actor, POLICIES.managesCash)) {
		const href = resolve('/(app)/entrega-efectivo/registrar');
		return undefined === persona
			? href
			: `${href}?${new URLSearchParams({ persona: String(persona) })}`;
	}
	return hasAnyRole(actor, POLICIES.receivesHandovers) ? resolve('/(app)/efectivo/recibir') : null;
}
