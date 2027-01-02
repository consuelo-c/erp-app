import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import type { HandoverList } from '#lib/server/services/cash-handovers.ts';
import { searchFormLayout, withoutComments } from '#lib/test-html.ts';
import Page from './+page.svelte';

function listOf(
	filters: HandoverList['filters'],
	handovers: HandoverList['handovers'] = [],
	count = 0
): string {
	const data = {
		handovers,
		count,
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
		endsWithSubmit: true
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

test('the total row reads «Total del periodo (N entregas)»', () => {
	const handover = {
		id: 1,
		handoverDate: '2026-10-05',
		giver: 'Carlos Gómez',
		giverId: 7,
		receiver: 'Ana Ruiz',
		receiverId: 9,
		amount: 100000,
		depositsAmount: 0,
		orderIds: [],
		note: null
	};
	const html = listOf({ from: '2026-10-01', to: '2026-10-31', person: 7, page: 1 }, [handover], 22);
	expect(html).toContain('Total del periodo (22 entregas)');
});

test('on desktop, «Entregó → Recibió» links each name to that person, and Caja stays plain', () => {
	const handover = {
		id: 1,
		handoverDate: '2026-10-05',
		giver: 'Carlos Gómez',
		giverId: 7,
		receiver: null,
		receiverId: null,
		amount: 100000,
		depositsAmount: 0,
		orderIds: [],
		note: null
	};
	const filters = { from: '2026-10-01', to: '2026-10-31', person: 7, page: 1 };
	const html = listOf(
		filters,
		[handover, { ...handover, id: 2, receiver: 'Ana Ruiz', receiverId: 9 }],
		2
	);
	expect(html).toContain('Entregó → Recibió');
	expect(html).toMatch(/<a [^>]*href="[^"]*\/efectivo\/recibir\?de=7[^"]*"[^>]*>Carlos Gómez<\/a>/);
	expect(html).toMatch(/<a [^>]*href="[^"]*\/efectivo\/recibir\?de=9[^"]*"[^>]*>Ana Ruiz<\/a>/);
	expect(html).not.toMatch(/<a [^>]*>Caja<\/a>/);
});
