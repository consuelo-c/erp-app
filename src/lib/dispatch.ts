import { formatBalance } from '#lib/format.ts';
import type { DeliveryMethod, OrderStatus, ReturnMethod } from '#lib/server/services/orders.ts';

const BEFORE_DELIVERY: readonly OrderStatus[] = ['CONFIRMED', 'PICKED', 'OUT_FOR_DELIVERY'];

export function receivableLine(order: {
	receivableId: number | null;
	status: OrderStatus;
}): string | null {
	if (null === order.receivableId || !BEFORE_DELIVERY.includes(order.status)) {
		return null;
	}
	return `Entregar cuenta de cobro Nº ${order.receivableId}`;
}

export type MoneyLine = {
	kind: 'collect' | 'return' | 'receivable';
	label: string;
	amount: string;
	detail?: string;
};

export type MoneyLinesOrder = {
	status: OrderStatus;
	receivableId: number | null;
	toCollect: number;
	depositPending: number;
	depositToReturn: number;
};

function collectDetail(toCollect: number, depositPending: number): string | undefined {
	if (depositPending <= 0) {
		return undefined;
	}
	if (toCollect <= depositPending) {
		return 'depósito';
	}
	return `saldo ${formatBalance(toCollect - depositPending)} + depósito ${formatBalance(depositPending)}`;
}

export function moneyLines(order: MoneyLinesOrder, direction?: 'delivery' | 'pickup'): MoneyLine[] {
	const lines: MoneyLine[] = [];
	if (null !== receivableLine(order)) {
		lines.push({
			kind: 'receivable',
			label: 'Entregar cuenta de cobro',
			amount: `Nº ${order.receivableId}`
		});
	}
	if (0 < order.toCollect) {
		const detail = collectDetail(order.toCollect, order.depositPending);
		lines.push({
			kind: 'collect',
			label: 'Cobrar',
			amount: formatBalance(order.toCollect),
			...(undefined === detail ? {} : { detail })
		});
	}
	if (0 < order.depositToReturn && 'delivery' !== direction) {
		lines.push({
			kind: 'return',
			label: 'Devolver depósito',
			amount: formatBalance(order.depositToReturn)
		});
	}
	return lines;
}

export const DIRECTION_FILTERS = ['DELIVERIES', 'PICKUPS'] as const;
export type DirectionFilter = (typeof DIRECTION_FILTERS)[number];

export const MOVER_FILTERS = ['COMPANY', 'CARRIER', 'CLIENT'] as const;
export type MoverFilter = (typeof MOVER_FILTERS)[number];

export type DispatchFilters = { directions: DirectionFilter[]; movers: MoverFilter[] };

export const ALL_DISPATCH_FILTERS: DispatchFilters = {
	directions: [...DIRECTION_FILTERS],
	movers: [...MOVER_FILTERS]
};

const DIRECTION_OF: Record<'delivery' | 'pickup', DirectionFilter> = {
	delivery: 'DELIVERIES',
	pickup: 'PICKUPS'
};

const MOVER_OF: Record<DeliveryMethod | ReturnMethod, MoverFilter> = {
	COMPANY_DELIVERY: 'COMPANY',
	COMPANY_PICKUP: 'COMPANY',
	EXTERNAL_CARRIER: 'CARRIER',
	CLIENT_PICKUP: 'CLIENT',
	CLIENT_RETURN: 'CLIENT'
};

type Trip = { direction: 'delivery' | 'pickup'; method: DeliveryMethod | ReturnMethod };

function isShown(row: Trip, { directions, movers }: DispatchFilters): boolean {
	return directions.includes(DIRECTION_OF[row.direction]) && movers.includes(MOVER_OF[row.method]);
}

export function filterDispatchRows<Row extends Trip>(
	rows: readonly Row[],
	filters: DispatchFilters
): Row[] {
	return rows.filter((row) => isShown(row, filters));
}

export function isEveryTileTicked({ directions, movers }: DispatchFilters): boolean {
	return (
		DIRECTION_FILTERS.every((direction) => directions.includes(direction)) &&
		MOVER_FILTERS.every((mover) => movers.includes(mover))
	);
}
