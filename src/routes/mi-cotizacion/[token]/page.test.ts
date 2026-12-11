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
	observations: null,
	breB: { qr: '', key: '' }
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

const QR = 'data:image/png;base64,AAAA';
const html = (breB: { qr: string; key: string }, terms = '<p>Términos</p>') =>
	render(Page, { props: { data: { ...data, terms, quote: { ...quote, breB } } } as never }).body;

test('Bre-B block: QR and llave, last on the page, after the answers and the terms', () => {
	const body = html({ qr: QR, key: '@consuelo' });
	expect(body).toContain('Paga con Bre-B');
	expect(body).toMatch(new RegExp(`<img class="breb__qr[^"]*" src="${QR}"`));
	expect(body).toContain('Llave: @consuelo');
	expect(body).toContain('Copiar');
	expect(body.indexOf('Paga con Bre-B')).toBeGreaterThan(body.indexOf('Términos'));
	expect(body.indexOf('Paga con Bre-B')).toBeGreaterThan(body.indexOf('Confirmar cotización'));
});

test('Bre-B block: llave without QR shows heading and llave only; no llave, no block', () => {
	const keyOnly = html({ qr: '', key: '@consuelo' });
	expect(keyOnly).toContain('Llave: @consuelo');
	expect(keyOnly).not.toContain('breb__qr');
	const none = html({ qr: QR, key: '' });
	expect(none).not.toContain('Paga con Bre-B');
	expect(none).not.toContain('breb__qr');
});

test('the answers row holds only the two buttons, not the Bre-B block', () => {
	const row =
		html({ qr: QR, key: '@c' }).match(/<div class="answers[^"]*">(.*?)<\/div>/s)?.[1] ?? '';
	expect(row).not.toContain('Bre-B');
});
