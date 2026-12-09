import { render } from 'svelte/server';
import { searchFormLayout, withoutComments } from '$lib/test-html';
import { expect, test } from 'vitest';
import type { ProductsToReady } from '$lib/server/services/reports';
import Page from './+page.svelte';

const report: ProductsToReady = {
	from: '2026-11-30',
	to: '2026-12-06',
	totals: [
		{ key: '7', name: 'Mantel blanco 3×3', qty: 12 },
		{ key: '3', name: 'Silla Tiffany dorada', qty: 120 }
	],
	days: [
		{
			date: '2026-12-04',
			products: [
				{
					key: '3',
					name: 'Silla Tiffany dorada',
					qty: 120,
					orders: [
						{ orderId: 123, clientName: 'Laura Gómez', time: '09:00', qty: 70 },
						{ orderId: 130, clientName: 'Postobón S.A.', time: null, qty: 50 }
					]
				}
			]
		},
		{
			date: '2026-12-05',
			products: [
				{
					key: '7',
					name: 'Mantel blanco 3×3',
					qty: 12,
					orders: [{ orderId: 131, clientName: 'Luz Marina Restrepo', time: '15:30', qty: 12 }]
				}
			]
		}
	]
};

type Data = {
	report: ProductsToReady;
	capturedAt: number | null;
	openOrderIds: number[] | null;
	text: string;
};

function pageOf(data: Data): string {
	return withoutComments(render(Page, { props: { data } as never }).body);
}

const ONLINE: Data = { report, capturedAt: null, openOrderIds: null, text: '' };

test('«Totales» first, then one section per delivery day, oldest first', () => {
	const body = pageOf(ONLINE);
	const totals = body.indexOf('Totales');
	const friday = body.indexOf('Vie 4 dic');
	const saturday = body.indexOf('Sáb 5 dic');
	expect(totals).toBeGreaterThan(-1);
	expect(friday).toBeGreaterThan(totals);
	expect(saturday).toBeGreaterThan(friday);
	expect(body).toMatch(/Mantel blanco 3×3[^]*?>12<[^]*?Silla Tiffany dorada[^]*?>120</);
});

test('the range and the product are the lists’ search form, kept in the URL', () => {
	const body = pageOf(ONLINE);
	expect(body).toMatch(/<form[^>]*method="GET"/);
	expect(searchFormLayout(body)).toEqual({
		rows: [['Desde', 'Hasta'], ['Producto']],
		endsWithSubmit: true,
		hasAutoSubmit: false
	});
	expect(body).toMatch(/name="desde"[^>]*value="2026-11-30"/);
	expect(body).toMatch(/name="hasta"[^>]*value="2026-12-06"/);
	expect(body).toMatch(/name="texto"[^>]*value=""/);
});

test('each order line names the order, the client and the time; only the order links to Despachos', () => {
	const body = pageOf(ONLINE);
	expect(body).toMatch(
		/<a[^>]*href="\/despachos\/123"[^>]*>\s*Pedido 123<\/a>\s*· Laura Gómez · 9:00 a\.m\.[^]*?>70</
	);
	expect(body).toMatch(
		/<a[^>]*href="\/despachos\/130"[^>]*>\s*Pedido 130<\/a>\s*· Postobón S\.A\.\s*</
	);
	expect(body).not.toContain('Sin conexión');
});

test('offline: the copy with «Sin conexión» and its time; only orders in Despachos’ copy open', () => {
	const body = pageOf({ report, capturedAt: 1796403600, openOrderIds: [131], text: '' });
	expect(body).toMatch(/Sin conexión · Datos del [^<]*/);
	expect(body).toContain('href="/despachos/131"');
	expect(body).not.toContain('href="/despachos/123"');
	expect(body).toContain('Pedido 123 · Laura Gómez');
});

test('no orders in the range is said, not an empty page', () => {
	const body = pageOf({ ...ONLINE, report: { ...report, totals: [], days: [] } });
	expect(body).toContain('No hay productos por alistar');
});

test('«Producto» filters totals and days by name, accents and case off; a day left empty goes', () => {
	const body = pageOf({ ...ONLINE, text: 'TIFFANY' });
	expect(body).toMatch(/name="texto"[^>]*value="TIFFANY"/);
	expect(body).toContain('Silla Tiffany dorada');
	expect(body).not.toContain('Mantel blanco');
	expect(body).not.toContain('Sáb 5 dic');
});

test('a filter matching nothing is said', () => {
	const body = pageOf({ ...ONLINE, text: 'vajilla' });
	expect(body).toContain('Ningún producto coincide');
});
