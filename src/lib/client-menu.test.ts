import { expect, test } from 'vitest';
import { clientMenu, clientMenuForOrders } from './client-menu.ts';

const LINKS = { quoteId: 7, orderId: 1074, receivableId: 4796 };

function summary(items: ReturnType<typeof clientMenu>) {
	return items.map(({ label, href, disabled }) => [label, disabled ? 'disabled' : href]);
}

test('sales sees the four items in order, each linking to its screen', () => {
	expect(summary(clientMenu(LINKS, ['SALES']))).toEqual([
		['Ir a la cotización', '/cotizaciones/7'],
		['Ir al pedido', '/pedidos/1074'],
		['Ir al despacho', '/despachos/1074'],
		['Ir a la cuenta de cobro', '/cuentas-de-cobro/4796']
	]);
});

test('an item whose record is missing is disabled, the order and its despacho included', () => {
	const none = { quoteId: null, orderId: null, receivableId: null };
	expect(summary(clientMenu(none, ['ADMIN'])).map(([, state]) => state)).toEqual([
		'disabled',
		'disabled',
		'disabled',
		'disabled'
	]);
	const quoteOnly = { ...none, quoteId: 7 };
	expect(summary(clientMenu(quoteOnly, ['MANAGER']))).toEqual([
		['Ir a la cotización', '/cotizaciones/7'],
		['Ir al pedido', 'disabled'],
		['Ir al despacho', 'disabled'],
		['Ir a la cuenta de cobro', 'disabled']
	]);
});

test('warehouse and drivers get quote, order and cuenta disabled, and keep the despacho', () => {
	for (const role of ['WAREHOUSE', 'DRIVER'] as const) {
		expect(summary(clientMenu(LINKS, [role]))).toEqual([
			['Ir a la cotización', 'disabled'],
			['Ir al pedido', 'disabled'],
			['Ir al despacho', '/despachos/1074'],
			['Ir a la cuenta de cobro', 'disabled']
		]);
	}
});

test('a list of orders gives one quote, order and despacho item per order, then one cuenta', () => {
	const orders = [
		{ orderId: 1074, quoteId: 7 },
		{ orderId: 1075, quoteId: null }
	];
	expect(summary(clientMenuForOrders({ orders, receivableId: 4796 }, ['SALES']))).toEqual([
		['Ir a la cotización 1074', '/cotizaciones/7'],
		['Ir al pedido 1074', '/pedidos/1074'],
		['Ir al despacho 1074', '/despachos/1074'],
		['Ir a la cotización 1075', 'disabled'],
		['Ir al pedido 1075', '/pedidos/1075'],
		['Ir al despacho 1075', '/despachos/1075'],
		['Ir a la cuenta de cobro', '/cuentas-de-cobro/4796']
	]);
	expect(
		summary(clientMenuForOrders({ orders, receivableId: 4796 }, ['DRIVER'])).map(
			([, state]) => state
		)
	).toEqual([
		'disabled',
		'disabled',
		'/despachos/1074',
		'disabled',
		'disabled',
		'/despachos/1075',
		'disabled'
	]);
});
