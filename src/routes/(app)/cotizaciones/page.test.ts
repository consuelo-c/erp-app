import { render } from 'svelte/server';
import { searchFormLayout, withoutComments } from '#lib/test-html.ts';
import { expect, test, vi } from 'vitest';
import type { QuotePage, QuoteSummary } from '#lib/server/services/quotes.ts';
import Page from './+page.svelte';

vi.mock('$app/state', () => ({ page: { url: new URL('http://localhost/cotizaciones') } }));

const quote: QuoteSummary = {
	id: 1043,
	clientName: 'Luz Marina Restrepo',
	eventDate: '2026-10-17',
	validUntil: '2026-10-01',
	state: 'EXPIRED',
	quoteTotal: 993600,
	isTransportPending: false,
	hasNotes: false
};

const THIS_WEEK: QuotePage['filters'] = { from: '2026-10-12', to: '2026-10-18', page: 1 };
const NO_FILTERS: QuotePage['filters'] = { page: 1 };

function listOf(quotes: QuoteSummary[], filters: QuotePage['filters']): string {
	const data = { quotes, total: quotes.length, pageCount: 1, filters, hasQuotes: true };
	return withoutComments(render(Page, { props: { data } as never }).body);
}

test('the shared GET form, always visible, with the dates and no state filter', () => {
	const body = listOf([quote], { ...THIS_WEEK, text: 'luz' });
	expect(body).toMatch(/<form[^>]*method="GET"/);
	expect(searchFormLayout(body)).toEqual({
		rows: [['Desde', 'Hasta'], ['Nombre, teléfono, usuario (WA) o número']],
		endsWithSubmit: true
	});
	expect(body).toMatch(/name="texto"[^>]*value="luz"/);
	expect(body).toMatch(/name="desde"[^>]*value="2026-10-12"/);
	expect(body).toMatch(/name="hasta"[^>]*value="2026-10-18"/);
	expect(body).not.toContain('bottom-sheet');
	expect(body).not.toContain('name="estado"');
	expect(body).not.toContain('name="novedad"');
});

test('rows still show their state', () => {
	expect(listOf([quote], THIS_WEEK)).toContain('Vencida');
});

test('a cancelled row shows Cancelada and no edit pencil, a valid one keeps it', () => {
	const cancelled = listOf([{ ...quote, state: 'CANCELLED' }], THIS_WEEK);
	expect(cancelled).toContain('Cancelada');
	expect(cancelled).not.toContain('Editar cotización #1043');
	expect(listOf([{ ...quote, state: 'VALID' }], THIS_WEEK)).toContain('Editar cotización #1043');
});

test('cleared dates are posted empty, and «Ver todas» clears them', () => {
	expect(listOf([quote], NO_FILTERS)).toMatch(/name="desde"[^>]*value=""/);
	expect(listOf([], THIS_WEEK)).toContain('href="/cotizaciones?desde=&amp;hasta="');
});
