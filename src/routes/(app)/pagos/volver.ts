import { resolve } from '$app/paths';
import { holdsAnyRole, POLICIES, type Role } from '$lib/roles';

/**
 * Where «Cancelar» and a save go back to. Only the order's own Pedidos or Despachos detail is
 * accepted (Despachos with its list search kept); anything else falls back to the order's detail.
 */
export function getReturnHref(
	volver: string | null,
	{ orderId, roles }: { orderId: number; roles: readonly Role[] }
): string {
	const id = String(orderId);
	const pedidos = resolve('/(app)/pedidos/[id]', { id });
	const despachos = resolve('/(app)/despachos/[id]', { id });
	if (null !== volver) {
		if (pedidos === volver) {
			return pedidos;
		}
		const [path, search = ''] = volver.split('?');
		if (despachos === path && !search.includes('#')) {
			const kept = new URLSearchParams(search);
			kept.delete('pago');
			return 0 === [...kept].length ? despachos : `${despachos}?${kept}`;
		}
	}
	return holdsAnyRole(roles, POLICIES.orders) ? pedidos : despachos;
}

/** The return address with the saved movement's id, for the «Pago registrado» notice. */
export function withPayment(href: string, movementId: number): string {
	const [path, search = ''] = href.split('?');
	const query = new URLSearchParams(search);
	query.set('pago', String(movementId));
	return `${path}?${query}`;
}

/** A cuenta de cobro's payment goes back to its own detail, the only address it accepts. */
export function getReceivableReturnHref(receivableId: number): string {
	return resolve('/(app)/cuentas-de-cobro/[id]', { id: String(receivableId) });
}
