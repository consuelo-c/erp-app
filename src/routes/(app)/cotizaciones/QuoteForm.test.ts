import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import QuoteForm from './QuoteForm.svelte';
import { withoutComments } from '$lib/test-html';

const options = { products: [], validUntil: '2026-12-15', validityDays: 7 };
const AFTER = 'Si es el mismo cliente, ábrelo y edítalo en vez de crear otro.';

test("«Nombre» and «Teléfono» are the shared fields, posted in the form's own payload, with no warning yet", () => {
	const body = render(QuoteForm, { props: { options, quote: null, form: null } }).body;
	expect(body).toMatch(/<input[^>]*id="client-name"[^>]*placeholder="Ej\. Postobón S\.A\."/);
	expect(body).toMatch(
		/<input[^>]*id="phone"[^>]*type="tel"[^>]*placeholder="310 442 8890"[^>]*autocomplete="off"/
	);
	expect(body).not.toMatch(/<input[^>]*id="(client-name|phone)"[^>]*name=/);
	expect(body).not.toContain(AFTER);
});

const PIN = 'aria-label="Abrir en Google Maps"';

function renderWithAddress(address1: string | null): string {
	const draft = {
		clientId: null,
		client: { name: 'Luz', phone: '3104428890', whatsapp: null },
		address1,
		address2: null,
		rentalDays: 1,
		items: [],
		discount: 0,
		discountPercent: null,
		transportCost: null,
		transportedBy: 'COMPANY',
		observations: null
	};
	const copy = { source: { kind: 'QUOTE', id: 1 }, draft, removed: [] };
	return render(QuoteForm, { props: { options, quote: null, copy: copy as never, form: null } })
		.body;
}

test('«Lugar del evento» shows the Google Maps pin, in a new tab, only once it has text', () => {
	expect(renderWithAddress(null)).not.toContain(PIN);
	const body = renderWithAddress('Hacienda Fizebad');
	const pin = body.match(/<a [^>]*aria-label="Abrir en Google Maps"[^>]*>/)?.[0] ?? '';
	expect(pin).toContain('target="_blank"');
	expect(pin).toMatch(
		/href="https:\/\/www\.google\.com\/maps\/search\/\?api=1&amp;query=Hacienda\+Fizebad"/
	);
	expect(body).toContain(PIN);
});

const CHECK = 'Revisa los campos marcados en rojo antes de guardar.';

function renderRefused(errors: Record<string, string>, message = CHECK): string {
	const form = { message, errors };
	return withoutComments(render(QuoteForm, { props: { options, quote: null, form } }).body);
}

test('the browser validates nothing: the form is novalidate, so its required controls raise no browser popup', () => {
	const body = render(QuoteForm, { props: { options, quote: null, form: null } }).body;
	expect(body).toMatch(/<form[^>]*\snovalidate/);
	expect(body).toMatch(/<input[^>]*id="event-date"[^>]*required/);
});

test('a refusal puts the banner first in the form, before any field', () => {
	const body = renderRefused({ event_date: 'Escoge la fecha del evento' });
	expect(body).toMatch(
		/<form[^>]*>\s*<div[^>]*data-form-banner[^>]*>\s*<div class="notice notice--error[^"]*"[^>]*>Revisa los campos/
	);
});

test('a wrong field is outlined with its message, and the transport chips as a group', () => {
	const body = renderRefused({
		valid_until: 'Escoge hasta cuándo es válida',
		transported_by: 'Escoge quién transporta'
	});
	expect(body).toMatch(/<input[^>]*id="valid-until"[^>]*aria-invalid="true"/);
	expect(body).toContain('Escoge hasta cuándo es válida</p>');
	expect(body).toMatch(/<fieldset[^>]*class="choice[^"]*choice--invalid/);
	expect(body).toContain('Escoge quién transporta</p>');
});
