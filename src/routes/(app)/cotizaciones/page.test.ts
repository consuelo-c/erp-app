import { render } from 'svelte/server';
import { searchFormLayout, withoutComments } from '#lib/test-html.ts';
import { expect, test } from 'vitest';
import type { QuotePage, QuoteSummary } from '#lib/server/services/quotes.ts';
import Page from './+page.svelte';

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
	const data = { quotes, total: quotes.length, pageCount: 1, filters, hasRecords: true };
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

test('a cancelled row shows Cancelada, and no row has an edit pencil', () => {
	const cancelled = listOf([{ ...quote, state: 'CANCELLED' }], THIS_WEEK);
	expect(cancelled).toContain('Cancelada');
	expect(listOf([{ ...quote, state: 'VALID' }], THIS_WEEK)).not.toContain('Editar cotización');
	expect(cancelled).not.toContain('aria-label="Editar"');
});

test('cleared dates are posted empty, and one «Ver todas» clears them, never repeated in the empty state', () => {
	expect(listOf([quote], NO_FILTERS)).toMatch(/name="desde"[^>]*value=""/);
	for (const body of [listOf([quote], THIS_WEEK), listOf([], THIS_WEEK)]) {
		expect(body).toMatch(
			/class="search-form__all-dates[^"]*" href="\?desde=&amp;hasta="[^>]*>\s*Ver todas\s*</
		);
		expect(body.match(/Ver todas/g)).toHaveLength(1);
		expect(body).not.toContain('Todas las fechas');
	}
});

function headerOf(body: string, label: string): string {
	const header = body.match(
		new RegExp(`<th[^>]*>(?:(?!</th>)[\\s\\S])*?${label}(?:(?!</th>)[\\s\\S])*?</th>`)
	);
	return header?.[0] ?? '';
}

test('every column with an order is a sort link, # active newest first', () => {
	const body = listOf([quote], THIS_WEEK);
	expect(headerOf(body, '#')).toMatch(/aria-sort="descending"/);
	expect(headerOf(body, 'Evento')).not.toContain('aria-sort');
	expect(headerOf(body, 'Evento')).toContain('href="?orden=date&amp;dir=asc"');
	expect(headerOf(body, '#')).toContain('href="?orden=id&amp;dir=asc"');
	expect(headerOf(body, 'Estado')).toContain('href="?orden=status&amp;dir=asc"');
	for (const [label, column] of [
		['Cliente', 'client'],
		['Válida hasta', 'validUntil'],
		['Total', 'total']
	]) {
		expect(headerOf(body, label)).toContain(`href="?orden=${column}&amp;dir=asc"`);
	}
});

test('the chosen sort is kept by the form', () => {
	const body = listOf([quote], { ...THIS_WEEK, sort: 'id', direction: 'asc' });
	expect(headerOf(body, '#')).toMatch(/aria-sort="ascending"/);
	expect(body).toMatch(/<input type="hidden" name="orden" value="id"/);
});

test('the table reads # | Cliente | Evento | Válida hasta | Estado | Total, on the shared table', () => {
	const body = listOf([quote], THIS_WEEK);
	const headings = [...body.matchAll(/<th[^>]*>(?:<a[^>]*>)?([^<]+)/g)].map(([, text]) =>
		text.trim()
	);
	expect(headings).toEqual(['#', 'Cliente', 'Evento', 'Válida hasta', 'Estado', 'Total']);
	const [cards, rows] = body.split('<table');
	expect(cards).toContain('Vencida');
	expect(rows).toContain('Vencida');
});

test('the phone card carries the badges in its head, and the notes mark and «Sin transporte» show', () => {
	const body = listOf([{ ...quote, hasNotes: true, isTransportPending: true }], THIS_WEEK);
	const [cards, rows] = body.split('<tbody');
	expect(cards).toContain('Vencida');
	expect(cards).toContain('Sin transporte');
	expect(rows).toContain('Vencida');
	expect(rows).toContain('aria-label="Tiene notas"');
	expect(rows).toContain('Sin transporte');
});

test('a quote with no event date reads «Sin fecha» on the row and the card', () => {
	expect(listOf([{ ...quote, eventDate: null }], THIS_WEEK).match(/Sin fecha/g)).toHaveLength(2);
});
