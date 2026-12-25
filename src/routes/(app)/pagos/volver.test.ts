import { expect, test } from 'vitest';
import { getReturnHref, withPayment } from './volver';

const office = { orderId: 12, roles: ['SALES' as const] };
const driver = { orderId: 12, roles: ['DRIVER' as const] };

test('the order’s Pedidos detail and Despachos detail are accepted, with Despachos’ search kept', () => {
	expect(getReturnHref('/pedidos/12', office)).toBe('/pedidos/12');
	expect(getReturnHref('/despachos/12', driver)).toBe('/despachos/12');
	expect(getReturnHref('/despachos/12?q=Laura&fecha=2026-11-20', driver)).toBe(
		'/despachos/12?q=Laura&fecha=2026-11-20'
	);
});

test('anything else falls back to the order’s own detail', () => {
	for (const volver of [
		null,
		'',
		'/pedidos/13',
		'/despachos/13',
		'/caja',
		'/pedidos/12/editar',
		'//evil.example/pedidos/12',
		'https://evil.example/pedidos/12',
		'/pedidos/12?x=1'
	]) {
		expect(getReturnHref(volver, office)).toBe('/pedidos/12');
		expect(getReturnHref(volver, driver)).toBe('/despachos/12');
	}
});

test('a stale «pago» in the search is dropped, and the saved movement is added', () => {
	expect(getReturnHref('/despachos/12?pago=4&q=Laura', driver)).toBe('/despachos/12?q=Laura');
	expect(withPayment('/pedidos/12', 77)).toBe('/pedidos/12?pago=77');
	expect(withPayment('/despachos/12?q=Laura', 77)).toBe('/despachos/12?q=Laura&pago=77');
});

test('a Caja movement’s detail is accepted too', () => {
	expect(getReturnHref('/caja/7', office)).toBe('/caja/7');
	expect(getReturnHref('/caja/7?x=1', office)).toBe('/pedidos/12');
	expect(getReturnHref('/caja/x', office)).toBe('/pedidos/12');
});

test('the order’s Pedidos detail is accepted with the origin it was opened from', () => {
	const origin = '/pedidos/12?volver=%2Fcaja%2F7';
	expect(getReturnHref(origin, office)).toBe(origin);
	expect(getReturnHref('/pedidos/12?volver=%2F%2Fevil.example', office)).toBe('/pedidos/12');
	expect(getReturnHref('/pedidos/12?volver=%2Fcaja%2F7&x=1', office)).toBe('/pedidos/12');
});
