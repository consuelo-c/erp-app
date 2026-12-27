import { render } from 'svelte/server';
import { expect, test, vi } from 'vitest';
import ErrorPage from './+error.svelte';
import Page from './+page.svelte';

const state = vi.hoisted(() => ({
	page: { error: { message: '' } as { message: string; renewHref?: string } }
}));
vi.mock('$app/state', () => state);

const quote = {
	id: 7,
	state: 'VALID',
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
	render(Page, {
		props: { data: { ...data, terms, quote: { ...quote, observations: 'Nota', breB } } } as never
	}).body;

test('Bre-B block: QR and llave, under the totals, before the answers and the terms', () => {
	const body = html({ qr: QR, key: '@consuelo' });
	expect(body).toContain('alt="Bre-B"');
	expect(body).toMatch(new RegExp(`<img class="breb__qr[^"]*" src="${QR}"`));
	expect(body).toContain('Llave: @consuelo');
	expect(body).toContain('Copiar');
	const breBAt = body.indexOf('alt="Bre-B"');
	expect(breBAt).toBeGreaterThan(body.indexOf('Totales'));
	expect(breBAt).toBeLessThan(body.indexOf('Observaciones'));
	expect(breBAt).toBeLessThan(body.indexOf('Solicitar cambios'));
	expect(breBAt).toBeLessThan(body.indexOf('Confirmar cotización'));
	expect(breBAt).toBeLessThan(body.indexOf('Términos'));
});

test('Bre-B block: llave without QR shows heading and llave only; no llave, no block', () => {
	const keyOnly = html({ qr: '', key: '@consuelo' });
	expect(keyOnly).toContain('Llave: @consuelo');
	expect(keyOnly).not.toContain('breb__qr');
	const none = html({ qr: QR, key: '' });
	expect(none).not.toContain('alt="Bre-B"');
	expect(none).not.toContain('breb__qr');
});

test('the answers row holds only the two buttons, not the Bre-B block', () => {
	const row =
		html({ qr: QR, key: '@c' }).match(/<div class="answers[^"]*">(.*?)<\/div>/s)?.[1] ?? '';
	expect(row).not.toContain('Bre-B');
});

const cancelled = (breB = { qr: QR, key: '@c' }) =>
	render(Page, {
		props: {
			data: { ...data, terms: '<p>Términos</p>', quote: { ...quote, state: 'CANCELLED', breB } }
		}
	} as never).body;

test('a cancelled quote says so, keeps the terms, and has no answers nor Bre-B', () => {
	const body = cancelled();
	expect(body).toContain('Esta cotización fue cancelada');
	expect(body).toContain('Términos');
	expect(body).not.toContain('Confirmar cotización');
	expect(body).not.toContain('Solicitar cambios');
	expect(body).not.toContain('Bre-B');
});

test("a valid quote's page has no cancelled notice", () => {
	expect(html({ qr: QR, key: '@c' })).not.toContain('fue cancelada');
});

test('a quote delivered by the company speaks to the client as «tú»', () => {
	const body = render(Page, { props: { data } as never }).body;
	expect(body).toContain('Entrega y recogida en tu evento');
	expect(body).not.toContain('su evento');
});

const headOf = (eventDate: string | null) =>
	render(Page, {
		props: {
			data: {
				...data,
				quote: { ...quote, eventDate, address1: 'Cra 43A #18-95', quoteTotal: 1234500 }
			}
		} as never
	}).head;

test('the head names the quote and the event day for the WhatsApp preview', () => {
	const head = headOf('2026-11-05');
	expect(head).toContain(
		'<meta property="og:title" content="Tu cotización #7 · Banquetes Consuelo C"/>'
	);
	expect(head).toMatch(/<meta property="og:description" content="Evento el [^"]*5[^"]*"\/>/);
	expect(head).not.toContain('Luz Marina');
	expect(head).not.toContain('Cra 43A');
	expect(head).not.toMatch(/1\.234\.500|1234500/);
});

test('without an event date, the description gives «Válida hasta»', () => {
	const head = headOf(null);
	expect(head).toMatch(/<meta property="og:description" content="Válida hasta [^"]*28[^"]*"\/>/);
	expect(head).not.toContain('Evento el');
});

test('an expired quote offers «Pedir una nueva por WhatsApp»; any other error does not', () => {
	state.page.error = { message: 'Esta cotización venció', renewHref: 'https://wa.me/1?text=nueva' };
	const expired = render(ErrorPage).body;
	expect(expired).toContain('Esta cotización venció');
	expect(expired).toContain('Pedir una nueva por WhatsApp');
	expect(expired).toContain('href="https://wa.me/1?text=nueva"');
	state.page.error = { message: 'Esta cotización ya no está disponible' };
	const unknown = render(ErrorPage).body;
	expect(unknown).toContain('ya no está disponible');
	expect(unknown).not.toContain('Pedir una nueva');
});
