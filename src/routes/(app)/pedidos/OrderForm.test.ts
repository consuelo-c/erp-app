import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import OrderForm from './OrderForm.svelte';
import { withoutComments } from '$lib/test-html';

const options = {
	products: [],
	transporters: [],
	company: { name: 'Consuelo C', address: 'Cra. 1' },
	hasFullClock: false,
	vacationSeasons: [],
	canBookVacationSeason: false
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
	gaps: { eventDate?: string | null; transportCost?: number | null } = {},
	formOptions: object = options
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
		props: {
			options: formOptions as never,
			order: null,
			conversion: conversion as never,
			form: null
		}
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

const SEASON = { from: '2026-12-23', to: '2027-01-18' };
const IN_SEASON = '2026-12-30';
const seasonOptions = { ...options, vacationSeasons: [SEASON] };
const REFUSAL =
	'No se toman pedidos en temporada de vacaciones (Mié 23 dic – Lun 18 ene). Pide a un gerente que lo cree.';
const NOTICE = 'Esta fecha está en temporada de vacaciones (Mié 23 dic – Lun 18 ene).';
const SAVE = /<button[^>]*type="submit"[^>]*>\s*Guardar pedido/;

test('Ventas converting an in-season quote sees the refusal under «Fecha del evento» and a disabled «Guardar»', () => {
	const body = withoutComments(renderQuoted(null, { eventDate: IN_SEASON }, seasonOptions));
	expect(body).toContain(`${REFUSAL}</p>`);
	expect(body).toMatch(/<input[^>]*id="event-date"[^>]*aria-invalid="true"/);
	expect(body).toMatch(/<button[^>]*disabled[^>]*>\s*Guardar pedido/);
});

test('a quote outside every season converts with no season message', () => {
	const body = renderQuoted(null, { eventDate: '2027-01-19' }, seasonOptions);
	expect(body).not.toContain('temporada de vacaciones');
	expect(body).not.toMatch(/<button[^>]*disabled[^>]*>\s*Guardar pedido/);
});

test('a manager converting an in-season quote gets the notice and an enabled «Guardar»', () => {
	const managerOptions = { ...seasonOptions, canBookVacationSeason: true };
	const body = withoutComments(renderQuoted(null, { eventDate: IN_SEASON }, managerOptions));
	expect(body).toContain(`${NOTICE}</p>`);
	expect(body).not.toContain('No se toman pedidos');
	expect(body).toMatch(SAVE);
	expect(body).not.toMatch(/<button[^>]*disabled[^>]*>\s*Guardar pedido/);
});

const saved = {
	id: 3,
	eventDate: IN_SEASON,
	deliveryDate: '2026-12-29',
	pickupDate: '2026-12-31',
	items: [],
	discount: 0,
	discountPercent: null,
	transportCost: 0,
	rentalDays: 1,
	observations: null,
	clientId: null,
	client: { name: 'Luz', phone: '3104428890', whatsapp: null },
	delivery: {
		time: null,
		carrier: null,
		method: 'COMPANY_DELIVERY',
		address_1: 'A',
		address_2: ''
	},
	pickup: { time: null, carrier: null, method: 'COMPANY_PICKUP', address_1: 'A', address_2: '' },
	depositAmount: 0,
	payments: []
};

test('Ventas editing an in-season saved order sees neither refusal nor notice', () => {
	const body = render(OrderForm, {
		props: { options: seasonOptions, order: saved as never, form: null }
	}).body;
	expect(body).not.toContain(REFUSAL);
	expect(body).not.toContain(NOTICE);
	expect(body).not.toMatch(/<button[^>]*disabled[^>]*>\s*Guardar pedido/);
});

test('an in-season trip date shows the season warning and «Guardar» stays enabled', () => {
	const body = render(OrderForm, {
		props: { options: seasonOptions, order: saved as never, form: null }
	}).body;
	expect(body).toContain('⚠ La entrega, Mar 29 dic, es en temporada de vacaciones.');
	expect(body).toContain('⚠ La recogida, Jue 31 dic, es en temporada de vacaciones.');
	expect(body).not.toMatch(/<button[^>]*disabled[^>]*>\s*Guardar pedido/);
});

test("an extension keeps its order's event date with no season error", () => {
	const body = render(OrderForm, {
		props: { options: seasonOptions, order: null, original: saved as never, form: null }
	}).body;
	expect(body).not.toContain(REFUSAL);
	expect(body).not.toContain(NOTICE);
});
