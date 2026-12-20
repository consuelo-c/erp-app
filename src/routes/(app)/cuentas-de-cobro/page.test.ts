import { render } from 'svelte/server';
import { expect, test, vi } from 'vitest';
import type { ReceivablePage, ReceivableSummary } from '#lib/server/services/receivables.ts';
import { searchFormLayout, withoutComments } from '#lib/test-html.ts';
import Page from './+page.svelte';

vi.mock('$app/state', () => ({ page: { url: new URL('http://localhost/cuentas-de-cobro') } }));

const receivable: ReceivableSummary = {
	id: 1250,
	clientName: 'Postobón S.A.',
	serviceDate: '2026-10-14',
	total: 480000,
	balance: 480000,
	isVoid: false
};

function listOf(filters: ReceivablePage['filters'], receivables = [receivable]): string {
	const data = { receivables, total: receivables.length, pageCount: 1, filters };
	return withoutComments(render(Page, { props: { data } as never }).body);
}

test('one GET form, always visible: Desde–Hasta first, then the text and «Con saldo pendiente», «Buscar» last', () => {
	const html = listOf({ page: 1, text: 'postobón', hasBalance: true, from: '2026-11-01' });
	expect(html).toMatch(/<form class="search-form[^"]*" method="GET"/);
	expect(html.match(/<form/g)).toHaveLength(1);
	expect(searchFormLayout(html)).toEqual({
		rows: [
			['Desde', 'Hasta'],
			['Nombre, teléfono, usuario (WA) o número', 'Saldo']
		],
		endsWithSubmit: true
	});
	expect(html).toContain('placeholder="Ej. Postobón, 604 576 o 1250"');
	expect(html).toMatch(/name="texto"[^>]*value="postobón"/);
	expect(html).toMatch(/<input[^>]*name="pendiente"[^>]*checked/);
	expect(html).toMatch(/name="desde"[^>]*value="2026-11-01"/);
	expect(html).not.toContain('search-button');
	expect(html).not.toContain('sheet');
});

test('the applied filters still read under the form', () => {
	const html = listOf({ page: 1, text: 'postobón', hasBalance: true });
	expect(html).toContain('1 cuenta de cobro · Búsqueda: postobón · Con saldo pendiente');
});

test('the range reads under the form, and with no match «Ver todas» clears the saved filters', () => {
	expect(listOf({ page: 1, from: '2026-11-01', to: '2026-11-30' })).toContain(
		'1 cuenta de cobro · 1 – 30 nov 2026'
	);
	expect(listOf({ page: 1, from: '2026-11-01' })).toContain('Desde ');
	expect(listOf({ page: 1, to: '2026-11-30' })).toContain('Hasta ');
	const none = listOf({ page: 1, from: '2026-11-01' }, []);
	expect(none).toContain('Ninguna cuenta de cobro coincide');
	expect(none).toMatch(/href="\/cuentas-de-cobro\?limpiar"/);
});

test('with no cuentas at all, no form', () => {
	const html = listOf({ page: 1 }, []);
	expect(html).toContain('Aún no hay cuentas de cobro.');
	expect(html).not.toContain('<form');
});

test('the date column reads «Fecha del servicio», in the table and in the mobile cards', () => {
	const html = listOf({ page: 1 });
	expect(html).toMatch(/<th[^>]*>Fecha del servicio<\/th>/);
	expect(html).not.toContain('Fecha de emisión');
	expect(html.match(/14 oct 2026/g)).toHaveLength(2);
});
