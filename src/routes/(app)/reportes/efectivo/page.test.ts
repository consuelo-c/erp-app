import { render } from 'svelte/server';
import { expect, test, vi } from 'vitest';
import type { HandoverList } from '$lib/server/services/cash-handovers';
import { searchFormLayout, withoutComments } from '$lib/test-html';
import Page from './+page.svelte';

vi.mock('$app/state', () => ({ page: { url: new URL('http://localhost/reportes/efectivo') } }));

function listOf(filters: HandoverList['filters']): string {
	const data = {
		handovers: [],
		count: 0,
		pageCount: 1,
		totals: { amount: 0, depositsAmount: 0, total: 0 },
		filters,
		people: [{ employeeId: 7, name: 'Carlos Gómez' }]
	};
	return withoutComments(render(Page, { props: { data } as never }).body);
}

test('one GET form, always visible: the dates first, then Persona, «Buscar» last', () => {
	const html = listOf({ from: '2026-10-01', to: '2026-10-31', person: 7, page: 1 });
	expect(html).toMatch(/<form class="search-form[^"]*" method="GET"/);
	expect(html.match(/<form/g)).toHaveLength(1);
	expect(searchFormLayout(html)).toEqual({
		rows: [['Desde', 'Hasta'], ['Persona']],
		endsWithSubmit: true,
		hasAutoSubmit: false
	});
	expect(html).toMatch(/name="desde"[^>]*value="2026-10-01"/);
	expect(html).toMatch(/<option value="7"[^>]*selected/);
	expect(html).not.toContain('search-button');
	expect(html).not.toContain('sheet');
});

test('the count line still reads the period, once', () => {
	const html = listOf({ from: '2026-10-01', to: '2026-10-31', person: 7, page: 1 });
	expect(html.match(/1 – 31 oct 2026 · 0 entregas/g)).toHaveLength(1);
});
