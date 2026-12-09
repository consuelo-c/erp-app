import { render } from 'svelte/server';
import { expect, test, vi } from 'vitest';
import type { ReceivablePage, ReceivableSummary } from '$lib/server/services/receivables';
import { searchFormLayout, withoutComments } from '$lib/test-html';
import Page from './+page.svelte';

vi.mock('$app/state', () => ({ page: { url: new URL('http://localhost/cuentas-de-cobro') } }));

const receivable: ReceivableSummary = {
	id: 1250,
	clientName: 'Postobón S.A.',
	issueDate: '2026-10-14',
	total: 480000,
	balance: 480000,
	isVoid: false
};

function listOf(filters: ReceivablePage['filters'], receivables = [receivable]): string {
	const data = { receivables, total: receivables.length, pageCount: 1, filters };
	return withoutComments(render(Page, { props: { data } as never }).body);
}

test('one GET form, always visible: the text and «Con saldo pendiente», «Buscar» last', () => {
	const html = listOf({ page: 1, text: 'postobón', hasBalance: true });
	expect(html).toMatch(/<form class="search-form[^"]*" method="GET"/);
	expect(html.match(/<form/g)).toHaveLength(1);
	expect(searchFormLayout(html)).toEqual({
		rows: [['Nombre, teléfono, usuario (WA) o número', 'Saldo']],
		endsWithSubmit: true,
		hasAutoSubmit: false
	});
	expect(html).toContain('placeholder="Ej. Postobón, 604 576 o 1250"');
	expect(html).toMatch(/name="texto"[^>]*value="postobón"/);
	expect(html).toMatch(/<input[^>]*name="pendiente"[^>]*checked/);
	expect(html).not.toContain('search-button');
	expect(html).not.toContain('sheet');
});

test('the applied filters still read under the form', () => {
	const html = listOf({ page: 1, text: 'postobón', hasBalance: true });
	expect(html).toContain('1 cuenta de cobro · Búsqueda: postobón · Con saldo pendiente');
});

test('with no cuentas at all, no form', () => {
	const html = listOf({ page: 1 }, []);
	expect(html).toContain('Aún no hay cuentas de cobro.');
	expect(html).not.toContain('<form');
});
