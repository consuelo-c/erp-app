import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import OrderForm from './OrderForm.svelte';
import { withoutComments } from '$lib/test-html';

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

function renderQuoted(
	address1: string | null,
	gaps: { eventDate?: string | null; transportCost?: number | null } = {}
): string {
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
		id: 7,
		...gaps,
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

const CHECK = 'Revisa los campos marcados en rojo antes de guardar.';

function renderRefused(errors: Record<string, string>, message = CHECK): string {
	const form = { message, errors };
	return withoutComments(render(OrderForm, { props: { options, order: null, form } }).body);
}

test('the browser validates nothing: the form is novalidate', () => {
	const body = render(OrderForm, { props: { options, order: null, form: null } }).body;
	expect(body).toMatch(/<form[^>]*\snovalidate/);
});

test('a refusal puts the banner first in the form, before any field', () => {
	const body = renderRefused({ event_date: 'Escoge la fecha del evento' });
	expect(body).toMatch(
		/<form[^>]*>\s*<div[^>]*data-form-banner[^>]*>\s*<div class="notice notice--error[^"]*"[^>]*>Revisa los campos/
	);
});

test('no refusal, no banner', () => {
	const body = withoutComments(
		render(OrderForm, { props: { options, order: null, form: null } }).body
	);
	expect(body).not.toContain('data-form-banner');
});

test('a wrong field is outlined with its message, a franja select and a clock field too', () => {
	const body = renderRefused({
		event_date: 'Escoge la fecha del evento',
		'delivery_attributes.time': 'Escoge la franja: mañana o tarde'
	});
	expect(body).toMatch(/<input[^>]*id="event-date"[^>]*aria-invalid="true"/);
	expect(body).toContain('Escoge la fecha del evento</p>');
	expect(body).toMatch(/<select[^>]*id="delivery-franja"[^>]*aria-invalid="true"/);
	expect(body).toContain('Escoge la franja: mañana o tarde</p>');
	expect(body).not.toMatch(/<input[^>]*id="pickup-date"[^>]*aria-invalid="true"/);
});

test('the full clock outlines its fields and shows the message', () => {
	const full = { ...options, hasFullClock: true };
	const form = { message: CHECK, errors: { 'delivery_attributes.time': 'Escribe la hora' } };
	const body = withoutComments(
		render(OrderForm, { props: { options: full, order: null, form } }).body
	);
	expect(body).toMatch(/<input[^>]*name="delivery-hour"[^>]*aria-invalid="true"/);
	expect(body).toContain('Escribe la hora</p>');
});

test('a message not tied to a field still gets its banner', () => {
	expect(renderRefused({}, 'Sin conexión')).toMatch(/data-form-banner[^>]*>[\s\S]*Sin conexión/);
});

test('the order from a quote shows a headline per gap, «#N» linking to the quote', () => {
	const headlineOf = (gaps: object) =>
		withoutComments(renderQuoted(null, gaps)).match(
			/Desde la cotización\s*<a href="\/cotizaciones\/7">#7<\/a>\.\s*([^<]*?)\s*<button/
		)?.[1];
	expect(headlineOf({ eventDate: '2026-12-12' })).toBe('FALTAN LAS HORAS');
	expect(headlineOf({ eventDate: '2026-12-12', transportCost: null })).toBe(
		'FALTAN LAS HORAS Y EL TRANSPORTE'
	);
	expect(headlineOf({})).toBe('FALTAN LAS FECHAS');
	expect(headlineOf({ transportCost: null })).toBe('FALTAN LAS FECHAS Y EL TRANSPORTE');
});

test('the ⓘ opens a native popover holding the detail text, inside the info notice', () => {
	const body = withoutComments(renderQuoted(null));
	const button = body.match(/<button[^>]*aria-label="Qué se copió"[^>]*>/)?.[0] ?? '';
	const target = button.match(/popovertarget="([^"]+)"/)?.[1];
	expect(target).toBeTruthy();
	expect(body).toMatch(
		new RegExp(`<div[^>]*id="${target}"[^>]*popover[^>]*>[^<]*Se copiaron el cliente`)
	);
	expect(body).toMatch(/class="notice notice--info[^"]*"[^>]*>\s*Desde la cotización/);
});
