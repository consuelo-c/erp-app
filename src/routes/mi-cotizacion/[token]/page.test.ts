import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import Page from './+page.svelte';

const quote = {
	id: 7,
	clientName: 'Luz Marina',
	createdOn: '2026-10-14',
	validUntil: '2026-10-28',
	eventDate: null,
	address1: null,
	address2: null,
	transportedBy: 'COMPANY',
	rentalDays: 1,
	items: [],
	itemsTotal: 0,
	discount: 0,
	transportCost: 0,
	quoteTotal: 0,
	observations: null
};
const data = {
	quote,
	confirmHref: 'https://wa.me/1?text=ok',
	changesHref: 'https://wa.me/1?text=no'
};

test('the two answers sit in one row, «Confirmar cotización» second, on the right', () => {
	const body = render(Page, { props: { data } as never }).body;
	const row = body.match(/<div class="answers[^"]*">(.*?)<\/div>/s)?.[1] ?? '';
	expect(row.indexOf('Solicitar cambios')).toBeGreaterThan(-1);
	expect(row.indexOf('Confirmar cotización')).toBeGreaterThan(row.indexOf('Solicitar cambios'));
});
