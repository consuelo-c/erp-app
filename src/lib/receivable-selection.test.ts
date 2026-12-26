import { expect, test } from 'vitest';
import { isPaidOrder, selectedOrderIds, selectionMoney } from './receivable-selection';

const order = (id: number, orderTotal: number, balance: number) => ({
	...{ id, orderTotal, balance },
	isCancelled: false
});

test('the origin pedido is always selected, ahead of the ticked ones', () => {
	expect(selectedOrderIds([7], 5)).toEqual([5, 7]);
	expect(selectedOrderIds([], 5)).toEqual([5]);
	expect(selectedOrderIds([5, 7], 5)).toEqual([5, 7]);
});

test('without an origin the ticked ones are the selection', () => {
	expect(selectedOrderIds([3, 4], null)).toEqual([3, 4]);
});

test('the money adds the selected pedidos that are not cancelled', () => {
	const orders = [
		order(5, 100, 40),
		order(7, 300, 0),
		{ ...order(9, 50, 50), isCancelled: true },
		order(11, 10, 10)
	];
	expect(selectionMoney(orders, [5, 7, 9])).toEqual({ total: 400, balance: 40 });
});

test('a pedido is paid when nothing is left to collect', () => {
	expect(isPaidOrder({ balance: 0 })).toBe(true);
	expect(isPaidOrder({ balance: -10 })).toBe(true);
	expect(isPaidOrder({ balance: 1 })).toBe(false);
});
