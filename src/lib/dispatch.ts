// Despachos' own readings of an order, shared with the browser: what the driver does with it on
// the road, apart from its money, which is the statement's.

import type { OrderStatus } from '$lib/server/services/orders';

// The cuenta travels with the truck: until the order is delivered, the driver hands it over.
const BEFORE_DELIVERY: readonly OrderStatus[] = ['CONFIRMED', 'PICKED', 'OUT_FOR_DELIVERY'];

/**
 * «Entregar cuenta de cobro Nº N»: a delivery instruction, outside the money statement. Null from
 * DELIVERED on and for an unbilled order; the statement's own row names the cuenta.
 */
export function receivableLine(order: {
	receivableId: number | null;
	status: OrderStatus;
}): string | null {
	if (null === order.receivableId || !BEFORE_DELIVERY.includes(order.status)) {
		return null;
	}
	return `Entregar cuenta de cobro Nº ${order.receivableId}`;
}
