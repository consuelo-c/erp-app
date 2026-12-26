import { expect, test } from 'vitest';
import {
	ALL_DISPATCH_FILTERS,
	filterDispatchRows,
	isEveryTileTicked,
	moneyLines,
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

const owing = {
	status: 'CONFIRMED',
	receivableId: null,
	toCollect: 850000,
	depositPending: 0,
	depositToReturn: 200000
} as const;

test('a delivery shows Cobrar only; a pickup shows Cobrar and Devolver, in every status', () => {
	expect(moneyLines(owing, 'delivery')).toEqual([
		{ kind: 'collect', label: 'Cobrar', amount: '$850.000' }
	]);
	expect(moneyLines({ ...owing, status: 'OUT_FOR_PICKUP' }, 'pickup')).toEqual([
		{ kind: 'collect', label: 'Cobrar', amount: '$850.000' },
		{ kind: 'return', label: 'Devolver depósito', amount: '$200.000' }
	]);
});

test('lines hide at $0', () => {
	expect(moneyLines({ ...owing, toCollect: 0, depositToReturn: 0 }, 'pickup')).toEqual([]);
});

test('an order without a trip direction shows every line', () => {
	expect(moneyLines(owing).map((line) => line.kind)).toEqual(['collect', 'return']);
});

test('a billed order adds the cuenta de cobro line, until Entregado, to its deposit lines', () => {
	const billed = { ...owing, receivableId: 4794, toCollect: 50000 };
	const receivable = { kind: 'receivable', label: 'Entregar cuenta de cobro', amount: 'Nº 4794' };
	const collect = { kind: 'collect', label: 'Cobrar', amount: '$50.000' };
	const giveBack = { kind: 'return', label: 'Devolver depósito', amount: '$200.000' };
	expect(moneyLines(billed, 'delivery')).toEqual([receivable, collect]);
	expect(moneyLines(billed, 'pickup')).toEqual([receivable, collect, giveBack]);
	expect(moneyLines({ ...billed, status: 'DELIVERED' }, 'pickup')).toEqual([collect, giveBack]);
	expect(moneyLines({ ...billed, toCollect: 0, depositToReturn: 0 })).toEqual([receivable]);
});

test('Cobrar says what it is made of: saldo and depósito, only the depósito, or nothing', () => {
	const detailOf = (toCollect: number, depositPending: number) =>
		moneyLines({ ...owing, toCollect, depositPending }, 'delivery')[0]?.detail;
	expect(detailOf(367600, 50000)).toBe('saldo $317.600 + depósito $50.000');
	expect(detailOf(50000, 50000)).toBe('depósito');
	expect(detailOf(317600, 0)).toBeUndefined();
});
