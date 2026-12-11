import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import OrderForm from './OrderForm.svelte';

const options = {
	products: [],
	transporters: [],
	company: { name: 'Consuelo C', address: 'Cra. 1' },
	hasFullClock: false
};
const AFTER = 'Si es el mismo cliente, ábrelo y edítalo en vez de crear otro.';

test("«Nombre» and «Teléfono» are the shared fields, posted in the form's own payload, with no warning yet", () => {
	const body = render(OrderForm, { props: { options, order: null, form: null } }).body;
	expect(body).toMatch(/<input[^>]*id="client-name"[^>]*placeholder="Ej\. Luz Marina Restrepo"/);
	expect(body).toMatch(
		/<input[^>]*id="phone"[^>]*type="tel"[^>]*placeholder="310 442 8890"[^>]*autocomplete="off"/
	);
	expect(body).not.toMatch(/<input[^>]*id="(client-name|phone)"[^>]*name=/);
	expect(body).not.toContain(AFTER);
});

const PIN = 'aria-label="Abrir en Google Maps"';

function renderQuoted(address1: string | null): string {
	const quote = {
		clientId: null,
		client: { name: 'Luz', phone: '3104428890', whatsapp: null },
		address1,
		address2: null,
		eventDate: null,
		rentalDays: 1,
		items: [],
		discount: 0,
		discountPercent: null,
		transportCost: 0,
		transportedBy: 'COMPANY',
		observations: null
	};
	const client = { id: 1, fullName: 'Luz', phone: '3104428890', whatsapp: null, isBanned: false };
	const methods = { deliveryMethod: 'COMPANY_DELIVERY', returnMethod: 'COMPANY_PICKUP' };
	const conversion = { quote, client, methods, holidayDates: [], allows: { convert: true } };
	return render(OrderForm, {
		props: { options, order: null, conversion: conversion as never, form: null }
	}).body;
}

test('«Dirección de entrega» shows the Google Maps pin, in a new tab, only once it has text', () => {
	expect(renderQuoted(null)).not.toContain(PIN);
	const body = renderQuoted('Cra 43A #18-95');
	const pin = body.match(/<a [^>]*aria-label="Abrir en Google Maps"[^>]*>/)?.[0] ?? '';
	expect(pin).toContain('target="_blank"');
	expect(pin).toMatch(
		/href="https:\/\/www\.google\.com\/maps\/search\/\?api=1&amp;query=Cra\+43A\+%2318-95"/
	);
	expect(body).toContain(PIN);
});
