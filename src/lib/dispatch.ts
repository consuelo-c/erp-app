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

export const DIRECTION_FILTERS = ['DELIVERIES', 'PICKUPS'] as const;
export type DirectionFilter = (typeof DIRECTION_FILTERS)[number];

export const MOVER_FILTERS = ['COMPANY', 'CARRIER', 'CLIENT'] as const;
export type MoverFilter = (typeof MOVER_FILTERS)[number];

/** Despachos' five tiles: the ticked directions and the ticked movers. */
export type DispatchFilters = { directions: DirectionFilter[]; movers: MoverFilter[] };

export const ALL_DISPATCH_FILTERS: DispatchFilters = {
	directions: [...DIRECTION_FILTERS],
	movers: [...MOVER_FILTERS]
};

const DIRECTION_OF: Record<'delivery' | 'pickup', DirectionFilter> = {
	delivery: 'DELIVERIES',
	pickup: 'PICKUPS'
};

// A client who hires its own carrier still moves the products itself: Cliente, not Transportador.
const MOVER_OF: Record<DeliveryMethod | ReturnMethod, MoverFilter> = {
	COMPANY_DELIVERY: 'COMPANY',
	COMPANY_PICKUP: 'COMPANY',
	EXTERNAL_CARRIER: 'CARRIER',
	CLIENT_PICKUP: 'CLIENT',
	CLIENT_RETURN: 'CLIENT'
};

type Trip = { direction: 'delivery' | 'pickup'; method: DeliveryMethod | ReturnMethod };

// Ticked tiles in a group add up; the two groups narrow each other. An empty group shows nothing.
function isShown(row: Trip, { directions, movers }: DispatchFilters): boolean {
	return directions.includes(DIRECTION_OF[row.direction]) && movers.includes(MOVER_OF[row.method]);
}

/** The day's rows the filters let through, late ones like any other, in their order. */
export function filterDispatchRows<Row extends Trip>(
	rows: readonly Row[],
	filters: DispatchFilters
): Row[] {
	return rows.filter((row) => isShown(row, filters));
}

/** Whether no tile is unticked, so nothing is hidden. */
export function isEveryTileTicked({ directions, movers }: DispatchFilters): boolean {
	return (
		DIRECTION_FILTERS.every((direction) => directions.includes(direction)) &&
		MOVER_FILTERS.every((mover) => movers.includes(mover))
	);
}
