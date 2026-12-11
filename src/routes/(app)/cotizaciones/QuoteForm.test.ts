import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import QuoteForm from './QuoteForm.svelte';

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
