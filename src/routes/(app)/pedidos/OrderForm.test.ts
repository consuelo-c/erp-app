import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import OrderForm from './OrderForm.svelte';
import { withoutComments } from '#lib/test-html.ts';

const options = {
	products: [],
	transporters: [],
	company: { name: 'Consuelo C', address: 'Cra. 1' },
	canSpecifyExactTime: false,
	vacationSeasons: [],
	canBookVacationSeason: false
};
const AFTER = 'Si es el mismo cliente, ábrelo y edítalo en vez de crear otro.';

test("«Nombre» and «Teléfono» are the shared fields, posted in the form's own payload, with no warning yet", () => {
	const body = render(OrderForm, {
		props: { options, order: null, cancelHref: '/pedidos', form: null }
	}).body;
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
			cancelHref: '/pedidos',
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
	return withoutComments(
		render(OrderForm, { props: { options, order: null, cancelHref: '/pedidos', form } }).body
	);
}

test('the browser validates nothing: the form is novalidate', () => {
	const body = render(OrderForm, {
		props: { options, order: null, cancelHref: '/pedidos', form: null }
	}).body;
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
		render(OrderForm, { props: { options, order: null, cancelHref: '/pedidos', form: null } }).body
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

test('the ⓘ is a help callout holding the detail text, inside the info notice', () => {
	const body = withoutComments(renderQuoted(null));
	expect(body).toMatch(/<button[^>]*aria-label="Qué se copió"/);
	expect(body).toMatch(/<div[^>]*popover[^>]*>[\s\S]*Se copiaron el cliente/);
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
	expect(body.replaceAll(/ svelte-\w+/g, '')).toContain(
		`<div class="notice notice--warning" role="alert">⚠ ${NOTICE} Puedes continuar igual.</div>`
	);
	expect(body).not.toContain(`${NOTICE}</p>`);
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
		props: { options: seasonOptions, order: saved as never, cancelHref: '/pedidos', form: null }
	}).body;
	expect(body).not.toContain(REFUSAL);
	expect(body).not.toContain(NOTICE);
	expect(body).not.toMatch(/<button[^>]*disabled[^>]*>\s*Guardar pedido/);
});

test('an in-season trip date shows the season warning and «Guardar» stays enabled', () => {
	const body = render(OrderForm, {
		props: { options: seasonOptions, order: saved as never, cancelHref: '/pedidos', form: null }
	}).body;
	expect(body).toContain('⚠ La entrega, Mar 29 dic, es en temporada de vacaciones.');
	expect(body).toContain('⚠ La recogida, Jue 31 dic, es en temporada de vacaciones.');
	expect(body).not.toMatch(/<button[^>]*disabled[^>]*>\s*Guardar pedido/);
});

test("an extension keeps its order's event date with no season error", () => {
	const body = render(OrderForm, {
		props: {
			options: seasonOptions,
			order: null,
			original: saved as never,
			cancelHref: '/pedidos',
			form: null
		}
	}).body;
	expect(body).not.toContain(REFUSAL);
	expect(body).not.toContain(NOTICE);
});

const manager = { ...options, canSpecifyExactTime: true };

function trip(time: string | null, isMarked = false) {
	const base = { time, carrier: null, method: 'COMPANY_PICKUP', address_1: 'A', address_2: '' };
	return isMarked ? { ...base, driver_set: true } : base;
}

function renderSaved(
	trips: { delivery: object; pickup: object },
	formOptions: object = manager,
	extra: object = {}
): string {
	const order = { ...saved, id: 42, ...trips };
	return withoutComments(
		render(OrderForm, {
			props: {
				options: formOptions as never,
				order: order as never,
				cancelHref: '/pedidos',
				form: null,
				...extra
			}
		}).body
	);
}

test('a manager sees a Franja and no clock, on a new order', () => {
	const body = withoutComments(
		render(OrderForm, {
			props: { options: manager, order: null, cancelHref: '/pedidos', form: null }
		}).body
	);
	expect(body).toMatch(/<select[^>]*id="delivery-franja"/);
	expect(body).toMatch(/<select[^>]*id="pickup-franja"/);
	expect(body).not.toContain('-hour');
	expect(body).not.toContain('Cambia si cambias la fecha.');
});

test('an exact time shows read-only, «Hora del conductor» when marked and «Hora» when not', () => {
	const marked = renderSaved({ delivery: trip('10:30', true), pickup: trip('09:00') });
	expect(marked).toMatch(/<label[^>]*for="delivery-read-only-time"[^>]*>Hora del conductor</);
	expect(marked).toMatch(
		/<input[^>]*id="delivery-read-only-time"[^>]*readonly[^>]*value="10:30 a\.m\."/
	);
	expect(marked).toMatch(/<label[^>]*for="pickup-read-only-time"[^>]*>Hora</);
	expect(marked).not.toContain('id="delivery-franja"');
});

test('a Franja trip keeps its selector with the saved Franja picked', () => {
	const body = renderSaved({ delivery: trip('08:00'), pickup: trip('14:00') });
	expect(body).toMatch(/<option[^>]*value="MORNING"[^>]*selected/);
	expect(body).not.toContain('read-only-time');
});

test('an extension starts with the original Franja, and empty when it had an exact time', () => {
	const extend = (original: object) =>
		withoutComments(
			render(OrderForm, {
				props: {
					options: manager,
					order: null,
					original: original as never,
					cancelHref: '/pedidos',
					form: null
				}
			}).body
		);
	const withFranja = extend({ ...saved, delivery: trip('14:00'), pickup: trip('09:00') });
	expect(withFranja).toMatch(/<option[^>]*value="AFTERNOON"[^>]*selected/);
	expect(withFranja).not.toContain('read-only-time');
	const withExact = extend({ ...saved, delivery: trip('08:00', true), pickup: trip('09:00') });
	expect(withExact).toMatch(/<option value="" selected[^>]*>Escoge la franja/);
	expect(withExact).not.toMatch(/<option[^>]*value="(MORNING|AFTERNOON)"[^>]*selected/);
});

const SAVED_CAN = 'Para especificar la hora exacta vaya a <a href="/despachos/42">despachos</a>';
const UNSAVED_CAN = 'Para especificar la hora exacta, guarde el pedido y vaya a despachos';
const SALES_TEXT = 'La hora exacta la pone el conductor o el gerente en';

test('the ⓘ says it per case: saved and allowed, not saved and allowed, Ventas saved and not saved', () => {
	const franjaTrips = { delivery: trip('08:00'), pickup: trip('14:00') };
	const savedAllowed = renderSaved(franjaTrips);
	expect(savedAllowed).toContain(SAVED_CAN);
	expect(savedAllowed).toMatch(/aria-label="Hora exacta"/);
	const exactAllowed = renderSaved({ delivery: trip('10:30', true), pickup: trip('09:00') });
	expect(exactAllowed).toContain(SAVED_CAN);

	const unsaved = (formOptions: object) =>
		withoutComments(
			render(OrderForm, {
				props: { options: formOptions as never, order: null, cancelHref: '/pedidos', form: null }
			}).body
		);
	expect(unsaved(manager)).toContain(UNSAVED_CAN);
	expect(unsaved(manager)).not.toContain('/despachos/');

	const salesSaved = renderSaved(franjaTrips, options);
	expect(salesSaved).toMatch(
		/La hora exacta la pone el conductor o el gerente en\s*<a href="\/despachos\/42">despachos<\/a>/
	);
	expect(salesSaved).not.toContain('Para especificar');
	const salesUnsaved = unsaved(options);
	expect(salesUnsaved).toContain(`${SALES_TEXT} despachos`);
	expect(salesUnsaved).not.toContain('/despachos/');
});

test('the ⓘ link is a plain link, so the unsaved-changes guard asks before leaving', () => {
	const body = renderSaved({ delivery: trip('08:00'), pickup: trip('14:00') });
	expect(body).toMatch(/<a href="\/despachos\/42">despachos<\/a>/);
	expect(body).not.toMatch(
		/<a[^>]*href="\/despachos\/42"[^>]*(target|download|data-sveltekit-reload)/
	);
});

function inputOf(body: string, id: string): string {
	return body.match(new RegExp(`<input[^>]*id="${id}"[^>]*>`))?.[0] ?? '';
}

test('editing an order saved with 0 shows «$0» in transport and deposit, with no placeholder', () => {
	const body = renderSaved({ delivery: trip('08:00'), pickup: trip('14:00') });
	for (const id of ['transport', 'deposit']) {
		expect(inputOf(body, id)).toContain('value="$0"');
		expect(inputOf(body, id)).not.toContain('placeholder="$0"');
	}
});

test('an extension starts with transport and deposit blank, even from an order saved with 0', () => {
	const body = withoutComments(
		render(OrderForm, {
			props: {
				options: manager,
				order: null,
				original: saved as never,
				cancelHref: '/pedidos',
				form: null
			}
		}).body
	);
	for (const id of ['transport', 'deposit']) {
		expect(inputOf(body, id)).not.toContain('value="$0"');
		expect(inputOf(body, id)).not.toContain('placeholder="$0"');
	}
});

test('a conversion brings the quoted transport, 0 included, and a blank deposit', () => {
	const body = renderQuoted(null, { transportCost: 0 });
	expect(inputOf(body, 'transport')).toContain('value="$0"');
	expect(inputOf(body, 'deposit')).not.toContain('value="$0"');
	expect(inputOf(body, 'deposit')).not.toContain('placeholder');
});

test('a conversion without a quoted transport says «Por acordar»; a new order has no «$0» placeholder', () => {
	expect(inputOf(renderQuoted(null, { transportCost: null }), 'transport')).toContain(
		'placeholder="Por acordar"'
	);
	const fresh = render(OrderForm, {
		props: { options, order: null, cancelHref: '/pedidos', form: null }
	}).body;
	for (const id of ['transport', 'deposit']) {
		expect(inputOf(fresh, id)).not.toContain('placeholder="$0"');
	}
});

const selectorButtons = (body: string) => body.match(/<button[^>]*aria-keyshortcuts="Control\+K"/g);
const searchFields = (body: string) => body.match(/<input[^>]*aria-label="Buscar producto"/g);

test('the order form has one product selector button and one search field, an extension none', () => {
	const fresh = render(OrderForm, {
		props: { options, order: null, cancelHref: '/pedidos', form: null }
	}).body;
	expect(selectorButtons(fresh)).toHaveLength(1);
	expect(searchFields(fresh)).toHaveLength(1);
	const extension = render(OrderForm, {
		props: {
			options: manager,
			order: null,
			original: saved as never,
			cancelHref: '/pedidos',
			form: null
		}
	}).body;
	expect(selectorButtons(extension)).toBeNull();
	expect(searchFields(extension)).toBeNull();
});

const line = {
	product_id: 5,
	name: 'Silla',
	qty: 4,
	list_price: 2500,
	unit_price: 2500,
	line_total: 10000
};

function renderBilled(isInAccounting: boolean): string {
	const billing = {
		receivableId: 9,
		clientId: 1,
		hasOtherOrders: false,
		serviceDate: '2026-12-05',
		lastOpenDay: '2027-01-10',
		isInAccounting
	};
	const order = { ...saved, id: 42, items: [line], clientId: 1, transportCost: 5000 };
	return withoutComments(
		render(OrderForm, {
			props: {
				options: manager,
				order: order as never,
				billing,
				cancelHref: '/pedidos',
				form: null
			}
		}).body
	);
}

test('a frozen order shows its billed fields read-only, no product selector, and the notice naming the cuenta', () => {
	const body = renderBilled(true);
	expect(body).toMatch(/<input[^>]*id="event-date"[^>]*readonly/);
	expect(body).toContain('la fecha del evento');
	expect(body).toMatch(/<input[^>]*id="rental-days"[^>]*readonly/);
	expect(body).toMatch(/<input[^>]*id="discount"[^>]*readonly/);
	expect(body).toMatch(/<input[^>]*id="transport"[^>]*readonly/);
	expect(body).toMatch(/<input[^>]*aria-label="Cantidad de Silla"[^>]*readonly/);
	expect(body).toMatch(/<input[^>]*aria-label="Precio a cobrar de Silla"[^>]*readonly/);
	expect(body).not.toContain('Quitar Silla');
	expect(body).not.toContain('Buscar producto para agregar');
	expect(body).toContain('La cuenta de cobro Nº 9 ya está en contabilidad');
	expect(body).not.toContain('reimprímala');
	expect(body).not.toMatch(/<input[^>]*id="client-name"[^>]*readonly/);
	expect(body).not.toMatch(/<input[^>]*id="deposit"[^>]*readonly/);
});

test('before the freeze, the billed order form and its notice are as always', () => {
	const body = renderBilled(false);
	expect(body).not.toMatch(/<input[^>]*id="rental-days"[^>]*readonly/);
	expect(body).not.toMatch(/<input[^>]*id="event-date"[^>]*readonly/);
	expect(body).toContain('Quitar Silla');
	expect(body).toContain('Buscar producto para agregar');
	expect(body).toContain('Este pedido está en la cuenta de cobro Nº 9: reimprímala si ya la');
	expect(body).not.toContain('ya está en contabilidad');
});

function positionsIn(body: string, markers: string[]): number[] {
	return markers.map((marker) => body.indexOf(marker));
}

test('the fields follow the order of the call: client, lugar, event, trips, products, the rest', () => {
	const body = render(OrderForm, {
		props: { options, order: null, cancelHref: '/pedidos', form: null }
	}).body;
	const positions = positionsIn(body, [
		'Buscar cliente',
		'Lugar del evento',
		'id="event-date"',
		'id="delivery-date"',
		'id="pickup-date"',
		'Buscar producto para agregar',
		'id="delivery-franja"',
		'id="delivery-method"',
		'id="observations"'
	]);
	expect(positions.every((position) => -1 < position)).toBe(true);
	expect(positions).toEqual([...positions].sort((first, second) => first - second));
});

test('one «Lugar del evento» label covers both addresses and does not call them optional', () => {
	const body = render(OrderForm, {
		props: { options, order: null, cancelHref: '/pedidos', form: null }
	}).body;
	expect(body).not.toContain('Lugar del evento (opcional)');
	const group = body.indexOf('Lugar del evento');
	expect(body.indexOf('id="delivery-address"')).toBeGreaterThan(group);
	expect(body.indexOf('id="pickup-address"')).toBeGreaterThan(group);
	expect(body.indexOf('id="pickup-address"')).toBeLessThan(body.indexOf('id="event-date"'));
});

test('an extension shows one helper above the table and a checkbox in each original line row', () => {
	const original = { ...saved, id: 42, items: [line, { ...line, product_id: 6, name: 'Mesa' }] };
	const body = withoutComments(
		render(OrderForm, {
			props: {
				options: manager,
				order: null,
				original: original as never,
				cancelHref: '/pedidos',
				form: null
			}
		}).body
	);
	expect(body.match(/Máximo, lo que tiene el pedido #42/g)).toHaveLength(1);
	const rows = body.match(/<tr[^>]*>[^]*?<\/tr>/g) ?? [];
	const checked = rows.filter((row) => row.includes('type="checkbox"'));
	expect(checked).toHaveLength(2);
	expect(checked.join()).toContain('Silla');
	expect(checked.join()).toContain('Mesa');
});

test('Transporte has a subhead per trip, short labels, and accessible names that name the trip', () => {
	const external = { ...trip('08:00'), method: 'EXTERNAL_CARRIER' };
	const body = renderSaved({ delivery: external, pickup: { ...external, time: '14:00' } });
	const transporte = body.slice(body.indexOf('>Transporte<'));
	expect(transporte).toMatch(/<h3[^>]*>↑ Entrega<\/h3>[\s\S]*<h3[^>]*>↓ Recogida<\/h3>/);
	for (const id of ['delivery-method', 'return-method', 'delivery-carrier', 'pickup-carrier']) {
		expect(transporte).toMatch(new RegExp(`<label[^>]*for="${id}"[^>]*>(Método|Transportador)</`));
	}
	expect(transporte).toMatch(/<select[^>]*id="delivery-method"[^>]*aria-label="Método de entrega"/);
	expect(transporte).toMatch(/<select[^>]*id="return-method"[^>]*aria-label="Método de retorno"/);
	expect(transporte).toMatch(
		/<select[^>]*id="delivery-carrier"[^>]*aria-label="Transportador de la entrega"/
	);
	expect(transporte).toMatch(
		/<select[^>]*id="pickup-carrier"[^>]*aria-label="Transportador del retorno"/
	);
	expect(transporte).toMatch(
		/<select[^>]*id="delivery-franja"[^>]*aria-label="Franja de la entrega"/
	);
});
