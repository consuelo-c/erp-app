import { resolve } from '$app/paths';
import { holdsAnyRole, POLICIES, type Role } from '#lib/roles.ts';
import { keptDespachos } from '../../../pagos/volver';

export function getIncidentReturnHref(
	volver: string | null,
	{ orderId, roles }: { orderId: number; roles: readonly Role[] }
): string {
	const id = String(orderId);
	const pedidos = resolve('/(app)/pedidos/[id]', { id });
	const despachos = resolve('/(app)/despachos/[id]', { id });
	if (null !== volver) {
		if (pedidos === volver) {
			return volver;
		}
		const kept = keptDespachos(volver, despachos);
		if (null !== kept) {
			return kept;
		}
	}
	return holdsAnyRole(roles, POLICIES.orders) ? pedidos : despachos;
}
