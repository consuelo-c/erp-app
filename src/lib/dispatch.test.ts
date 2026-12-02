import { expect, test } from 'vitest';
import {
	ALL_DISPATCH_FILTERS,
	filterDispatchRows,
	isEveryTileTicked,
	receivableLine,
	type DirectionFilter,
	type MoverFilter
} from './dispatch';
import type { OrderStatus } from './server/services/orders';

test("the driver hands a billed order's cuenta over until it is delivered, then nothing", () => {
	const line = (status: OrderStatus) => receivableLine({ receivableId: 4794, status });
	for (const status of ['CONFIRMED', 'PICKED', 'OUT_FOR_DELIVERY'] as const) {
		expect(line(status)).toBe('Entregar cuenta de cobro Nº 4794');
	}
	for (const status of ['DELIVERED', 'OUT_FOR_PICKUP', 'COMPLETED', 'CANCELLED'] as const) {
		expect(line(status)).toBeNull();
	}
	expect(receivableLine({ receivableId: null, status: 'CONFIRMED' })).toBeNull();
});

// One row per direction and method, the pickups late: the filters don't care when a row is due.
const rows = [
	{ id: 1, direction: 'delivery', method: 'COMPANY_DELIVERY', isLate: false },
	{ id: 2, direction: 'delivery', method: 'EXTERNAL_CARRIER', isLate: false },
	{ id: 3, direction: 'delivery', method: 'CLIENT_PICKUP', isLate: false },
	{ id: 4, direction: 'pickup', method: 'COMPANY_PICKUP', isLate: true },
	{ id: 5, direction: 'pickup', method: 'EXTERNAL_CARRIER', isLate: true },
	{ id: 6, direction: 'pickup', method: 'CLIENT_RETURN', isLate: true }
] as const;

function shown(directions: DirectionFilter[], movers: MoverFilter[]): number[] {
	return filterDispatchRows(rows, { directions, movers }).map((row) => row.id);
}

test('every tile ticked shows every row, late ones included', () => {
	expect(filterDispatchRows(rows, ALL_DISPATCH_FILTERS).map((row) => row.id)).toEqual([
		1, 2, 3, 4, 5, 6
	]);
});

test('Entrega and Empresa show only the deliveries the company makes', () => {
	expect(shown(['DELIVERIES'], ['COMPANY'])).toEqual([1]);
});

test('Recogida and Cliente show only the returns the client brings back, late ones included', () => {
	expect(shown(['PICKUPS'], ['CLIENT'])).toEqual([6]);
});

test('ticked tiles in a group add up: Entrega with Transp. and Cliente', () => {
	expect(shown(['DELIVERIES'], ['CARRIER', 'CLIENT'])).toEqual([2, 3]);
	expect(shown(['DELIVERIES', 'PICKUPS'], ['COMPANY'])).toEqual([1, 4]);
});

test('a group with no tile ticked shows nothing', () => {
	expect(shown([], ['COMPANY', 'CARRIER', 'CLIENT'])).toEqual([]);
	expect(shown(['DELIVERIES', 'PICKUPS'], [])).toEqual([]);
});

test('only every tile ticked counts as all of them', () => {
	expect(isEveryTileTicked(ALL_DISPATCH_FILTERS)).toBe(true);
	expect(
		isEveryTileTicked({
			directions: ['PICKUPS', 'DELIVERIES'],
			movers: ['CLIENT', 'CARRIER', 'COMPANY']
		})
	).toBe(true);
	expect(
		isEveryTileTicked({ directions: ['DELIVERIES', 'PICKUPS'], movers: ['COMPANY', 'CLIENT'] })
	).toBe(false);
	expect(isEveryTileTicked({ directions: [], movers: ['COMPANY', 'CARRIER', 'CLIENT'] })).toBe(
		false
	);
});
