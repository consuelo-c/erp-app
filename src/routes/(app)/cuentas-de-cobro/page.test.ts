import { render } from 'svelte/server';
import { expect, test, vi } from 'vitest';
import type { ReceivablePage, ReceivableSummary } from '#lib/server/services/receivables.ts';
import { searchFormLayout, withoutComments } from '#lib/test-html.ts';
import Page from './+page.svelte';

vi.mock('$app/state', () => ({
	page: { url: new URL('http://localhost/cuentas-de-cobro?pendiente=1') }
}));

const receivable: ReceivableSummary = {
	id: 1250,
	clientName: 'Postobón S.A.',
	serviceDate: '2026-10-14',
	total: 480000,
	balance: 480000,
	isVoid: false,
	isInAccounting: false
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
	expect(html).toMatch(/<th[^>]*>\s*<a[^>]*>Fecha del servicio<svg/);
	expect(html).not.toContain('Fecha de emisión');
	expect(html.match(/14 oct 2026/g)).toHaveLength(2);
});

function headerOf(body: string, label: string): string {
	const header = body.match(
		new RegExp(`<th[^>]*>(?:(?!</th>)[\\s\\S])*?${label}(?:(?!</th>)[\\s\\S])*?</th>`)
	);
	return header?.[0] ?? '';
}

test('Nº and Fecha del servicio are sort links; with no sort, the date is active, latest first', () => {
	const html = listOf({ page: 1 });
	expect(headerOf(html, 'Fecha del servicio')).toMatch(/aria-sort="descending"/);
	expect(headerOf(html, 'Fecha del servicio')).toContain(
		'href="?pendiente=1&amp;orden=date&amp;dir=asc"'
	);
	expect(headerOf(html, 'Nº')).not.toContain('aria-sort');
	expect(headerOf(html, 'Nº')).toContain('href="?pendiente=1&amp;orden=id&amp;dir=asc"');
	for (const label of ['Cliente', 'Total', 'Saldo']) {
		expect(headerOf(html, label)).not.toContain('<a');
	}
});

test('the chosen sort is the active header, its link flips it, and the form keeps it', () => {
	const html = listOf({ page: 1, sort: 'id', direction: 'desc' });
	expect(headerOf(html, 'Nº')).toMatch(/aria-sort="descending"/);
	expect(headerOf(html, 'Nº')).toContain('href="?pendiente=1&amp;orden=id&amp;dir=asc"');
	expect(headerOf(html, 'Fecha del servicio')).not.toContain('aria-sort');
	expect(html).toMatch(/<input type="hidden" name="orden" value="id"/);
	expect(html).toMatch(/<input type="hidden" name="dir" value="desc"/);
});

test('no pencil column; a cuenta en contabilidad shows the badge on its row and card, an open one nothing', () => {
	const html = listOf({ page: 1 }, [
		{ ...receivable, id: 1250, isInAccounting: true },
		{ ...receivable, id: 1251, isInAccounting: false }
	]);
	expect(html).not.toContain('icons.svg#edit');
	expect(html).not.toContain('/editar');
	expect(html).not.toContain('aria-label="Editar"');
	expect(html.match(/>En contabilidad</g)).toHaveLength(2);
	const [cards, rows] = html.split('<tbody');
	expect(cards).toMatch(/<b>Nº 1250<\/b>\s*<span class="badge[^"]*">En contabilidad<\/span>/);
	expect(rows).toMatch(
		/<tr[^>]*>(?:(?!<\/tr>)[\s\S])*>1250<(?:(?!<\/tr>)[\s\S])*>En contabilidad</
	);
	expect(rows).not.toMatch(
		/<tr[^>]*>(?:(?!<\/tr>)[\s\S])*>1251<(?:(?!<\/tr>)[\s\S])*En contabilidad/
	);
});

test('«Nueva cuenta de cobro» opens the bare picker, with the list or without cuentas', () => {
	for (const html of [listOf({ page: 1 }), listOf({ page: 1 }, [])]) {
		expect(html).toMatch(
			/<a[^>]*href="\/cuentas-de-cobro\/nueva"[^>]*>[\s\S]*?Nueva cuenta de cobro/
		);
	}
});
