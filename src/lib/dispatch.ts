// Despachos' own readings of an order, shared with the browser: what the driver does with it on
// the road, apart from its money, which is the statement's.

import type { DeliveryMethod, OrderStatus, ReturnMethod } from '$lib/server/services/orders';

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

export const DIRECTION_FILTERS = ['ALL', 'DELIVERIES', 'PICKUPS'] as const;
export type DirectionFilter = (typeof DIRECTION_FILTERS)[number];

export const MOVER_FILTERS = ['ALL', 'COMPANY', 'CARRIER', 'CLIENT'] as const;
export type MoverFilter = (typeof MOVER_FILTERS)[number];

/** Despachos' two chip rows: which way the products go, and who moves them. */
export type DispatchFilters = { direction: DirectionFilter; mover: MoverFilter };

export const NO_DISPATCH_FILTERS: DispatchFilters = { direction: 'ALL', mover: 'ALL' };

const DIRECTION_OF: Record<Exclude<DirectionFilter, 'ALL'>, 'delivery' | 'pickup'> = {
	DELIVERIES: 'delivery',
	PICKUPS: 'pickup'
};

// A client who hires its own carrier still moves the products itself: Cliente, not Transportador.
const MOVER_OF: Record<DeliveryMethod | ReturnMethod, Exclude<MoverFilter, 'ALL'>> = {
	COMPANY_DELIVERY: 'COMPANY',
	COMPANY_PICKUP: 'COMPANY',
	EXTERNAL_CARRIER: 'CARRIER',
	CLIENT_PICKUP: 'CLIENT',
	CLIENT_RETURN: 'CLIENT'
};

type Trip = { direction: 'delivery' | 'pickup'; method: DeliveryMethod | ReturnMethod };

function isShown(row: Trip, { direction, mover }: DispatchFilters): boolean {
	const isDirectionShown = 'ALL' === direction || DIRECTION_OF[direction] === row.direction;
	const isMoverShown = 'ALL' === mover || MOVER_OF[row.method] === mover;
	return isDirectionShown && isMoverShown;
}

/** The day's rows the filters let through, late ones like any other, in their order. */
export function filterDispatchRows<Row extends Trip>(
	rows: readonly Row[],
	filters: DispatchFilters
): Row[] {
	return rows.filter((row) => isShown(row, filters));
}
