import { render } from 'svelte/server';
import { searchFormLayout, withoutComments } from '#lib/test-html.ts';
import { expect, test } from 'vitest';
import type { ProductsToReady } from '#lib/server/services/reports.ts';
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
						{ orderId: 123, clientName: 'Laura Gómez', time: '09:00', isMarked: true, qty: 70 },
						{ orderId: 130, clientName: 'Postobón S.A.', time: null, isMarked: false, qty: 50 }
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
					orders: [
						{
							orderId: 131,
							clientName: 'Luz Marina Restrepo',
							time: '08:00',
							isMarked: false,
							qty: 12
						}
					]
				}
			]
		}
	]
};

type Data = {
	report: ProductsToReady;
	capturedAt: number | null;
	text: string;
};

function pageOf(data: Data): string {
	return withoutComments(render(Page, { props: { data } as never }).body);
}

const ONLINE: Data = { report, capturedAt: null, text: '' };

test('two jump links, then «Totales» and «Por día» sections, both open', () => {
	const body = pageOf(ONLINE);
	expect(body).toMatch(/<a[^>]*href="#totales"[^>]*>\s*Totales\s*</);
	expect(body).toMatch(/<a[^>]*href="#por-dia"[^>]*>\s*Por día\s*</);
	expect(body).toMatch(/<a[^>]*class="[^"]*tap-link/);
	expect(body.indexOf('id="por-dia"')).toBeGreaterThan(body.indexOf('id="totales"'));
	expect(body).toMatch(/<h2[^>]*>Totales<\/h2>/);
	expect(body).toMatch(/<h2[^>]*>Por día<\/h2>/);
});

test('nothing collapses and there is no pedidos list', () => {
	const body = pageOf(ONLINE);
	expect(body).not.toMatch(/<details|<summary|role="tab"| hidden[ >=]/);
	expect(body).not.toContain('Pedido');
	expect(body).not.toContain('/despachos/');
	expect(body).not.toContain('Laura Gómez');
});

test('Por día: one heading per day, oldest first, each with its products', () => {
	const body = pageOf(ONLINE);
	const friday = body.indexOf('Vie 4 dic');
	const saturday = body.indexOf('Sáb 5 dic');
	expect(friday).toBeGreaterThan(-1);
	expect(saturday).toBeGreaterThan(friday);
	expect(body).toMatch(/<h3[^>]*>Vie 4 dic<\/h3>[^]*?Silla Tiffany dorada[^]*?>120</);
	expect(body).toMatch(/<h3[^>]*>Sáb 5 dic<\/h3>[^]*?Mantel blanco 3×3[^]*?>12</);
});

test('Totales lists the whole range in alphabetical order, then Por día', () => {
	const body = pageOf(ONLINE);
	expect(body).toMatch(
		/id="totales"[^]*?Mantel blanco 3×3[^]*?>12<[^]*?Silla Tiffany dorada[^]*?>120</
	);
});

test('products sort alphabetically, with no category grouping', () => {
	const unsorted = structuredClone(report);
	unsorted.totals = [
		{ key: '3', name: 'Silla', qty: 1 },
		{ key: '9', name: 'Ánfora', qty: 2 },
		{ key: '5', name: 'Mesa', qty: 3 }
	];
	const body = pageOf({ ...ONLINE, report: unsorted });
	const at = (name: string) => body.indexOf(name);
	expect(at('Ánfora')).toBeGreaterThan(-1);
	expect(at('Mesa')).toBeGreaterThan(at('Ánfora'));
	expect(at('Silla')).toBeGreaterThan(at('Mesa'));
});

test('every line is a tap target that ticks it; none starts ticked', () => {
	const body = pageOf(ONLINE);
	expect(body.match(/<button[^>]*aria-pressed="false"/g)).toHaveLength(4);
	expect(body).not.toContain('aria-pressed="true"');
});

test('each section counts its lines, and Totales carries its hint', () => {
	const body = pageOf(ONLINE);
	expect(body).toMatch(/id="totales"[^]*?0 de 2 listos/);
	expect(body).toMatch(/id="por-dia"[^]*?0 de 2 listos/);
	expect(body).toContain('Marcar un total marca ese producto en todos los días.');
});

test('the counts include the lines the search hides', () => {
	const body = pageOf({ ...ONLINE, text: 'tiffany' });
	expect(body).not.toContain('Mantel blanco');
	expect(body).toMatch(/id="totales"[^]*?0 de 2 listos/);
});

test('the only form is the search: ticks are not posted', () => {
	const body = pageOf(ONLINE);
	expect(body.match(/<form/g)).toHaveLength(1);
	expect(body).not.toMatch(/method="POST"|type="checkbox"/i);
});

test('the range and the product are the lists’ search form, kept in the URL', () => {
	const body = pageOf(ONLINE);
	expect(body).toMatch(/<form[^>]*method="GET"/);
	expect(searchFormLayout(body)).toEqual({
		rows: [['Desde', 'Hasta'], ['Producto']],
		endsWithSubmit: true
	});
	expect(body).toMatch(/name="desde"[^>]*value="2026-11-30"/);
	expect(body).toMatch(/name="hasta"[^>]*value="2026-12-06"/);
	expect(body).toMatch(/name="texto"[^>]*value=""/);
	expect(body).not.toContain('Sin conexión');
});

test('offline: the last copy with «Sin conexión» and its time', () => {
	const body = pageOf({ report, capturedAt: 1796403600, text: '' });
	expect(body).toMatch(/Sin conexión · Datos del [^<]*/);
	expect(body).toContain('Silla Tiffany dorada');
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
