import { expect, test } from 'vitest';
import {
	filterDispatchRows,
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

function shown(direction: DirectionFilter, mover: MoverFilter): number[] {
	return filterDispatchRows(rows, { direction, mover }).map((row) => row.id);
}

test('Despachos shows every row until a filter is chosen', () => {
	expect(shown('ALL', 'ALL')).toEqual([1, 2, 3, 4, 5, 6]);
});

test('Entregas shows only deliveries and Recogidas only pickups, late ones included', () => {
	expect(shown('DELIVERIES', 'ALL')).toEqual([1, 2, 3]);
	expect(shown('PICKUPS', 'ALL')).toEqual([4, 5, 6]);
});

test('who moves the products: the company, a transportador, or the client however it comes', () => {
	expect(shown('ALL', 'COMPANY')).toEqual([1, 4]);
	expect(shown('ALL', 'CARRIER')).toEqual([2, 5]);
	expect(shown('ALL', 'CLIENT')).toEqual([3, 6]);
});

test('both filters together leave only the rows matching each', () => {
	expect(shown('PICKUPS', 'CLIENT')).toEqual([6]);
	expect(shown('DELIVERIES', 'CARRIER')).toEqual([2]);
});
