import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import OrderLines from './OrderLines.svelte';
import { withoutComments } from '#lib/test-html.ts';

const chair = { productId: 5, name: 'Silla', listPrice: 2500, qty: '12', unitPrice: '2.500' };

function renderLines(availability: Map<number, number>, errors: Record<string, string> = {}) {
	return withoutComments(
		render(OrderLines, {
			props: {
				lines: [chair],
				products: [],
				availability,
				rangeLabel: 'del 5 al 7 dic',
				rentalDays: 1,
				lineTotals: [30000],
				errorOf: (path: string) => errors[path]
			}
		}).body
	);
}

test('an overbooked line says «Faltan N» in its row, on the phone summary too', () => {
	const body = renderLines(new Map([[5, 8]]));
	expect(body).toMatch(/<summary[^>]*>(?:(?!<\/summary>)[\s\S])*Faltan 4/);
	expect(body).not.toMatch(/>⚠<\/span>/);
});

test('a line within the inventory has no «Faltan»', () => {
	expect(renderLines(new Map([[5, 20]]))).not.toContain('Faltan');
});

test('«Agrega al menos un producto» shows under the product picker, not above the lines', () => {
	const body = renderLines(new Map(), { order_items: 'Agrega al menos un producto' });
	const message = body.indexOf('Agrega al menos un producto');
	expect(message).toBeGreaterThan(body.indexOf('Buscar producto'));
	expect(body.match(/Agrega al menos un producto/g)).toHaveLength(1);
});
