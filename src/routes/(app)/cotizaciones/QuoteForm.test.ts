import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import QuoteForm from './QuoteForm.svelte';
import { withoutComments } from '#lib/test-html.ts';

const options = {
	products: [],
	validUntil: '2026-12-15',
	validityDays: 7,
	vacationSeasons: [],
	canBookVacationSeason: false
};
const AFTER = 'Si es el mismo cliente, ábrelo y edítalo en vez de crear otro.';

test("«Nombre» and «Teléfono» are the shared fields, posted in the form's own payload, with no warning yet", () => {
	const body = render(QuoteForm, {
		props: { options, quote: null, cancelHref: '/cotizaciones', form: null }
	}).body;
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
	return render(QuoteForm, {
		props: { options, quote: null, copy: copy as never, cancelHref: '/cotizaciones', form: null }
	}).body;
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
	return withoutComments(
		render(QuoteForm, { props: { options, quote: null, cancelHref: '/cotizaciones', form } }).body
	);
}

test('the browser validates nothing: the form is novalidate, so its required controls raise no browser popup', () => {
	const body = render(QuoteForm, {
		props: { options, quote: null, cancelHref: '/cotizaciones', form: null }
	}).body;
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

const SEASON = { from: '2026-12-23', to: '2027-01-18' };
const seasonOptions = { ...options, vacationSeasons: [SEASON] };
const NOTICE = 'Esta fecha está en temporada de vacaciones (Mié 23 dic – Lun 18 ene).';
const SAVE_DISABLED = /<button[^>]*disabled[^>]*>\s*Guardar cotización/;

const savedQuote = {
	id: 5,
	clientId: null,
	client: { name: 'Luz', phone: '3104428890', whatsapp: null },
	address1: null,
	address2: null,
	eventDate: '2026-12-30',
	validUntil: '2027-01-05',
	rentalDays: 1,
	items: [],
	discount: 0,
	discountPercent: null,
	transportCost: 0,
	transportedBy: 'COMPANY',
	observations: null,
	notes: [],
	allows: {}
};

test('Ventas on a new quote with no date sees no season message', () => {
	const body = render(QuoteForm, {
		props: { options: seasonOptions, quote: null, cancelHref: '/cotizaciones', form: null }
	});
	expect(body.body).not.toContain('temporada de vacaciones');
	expect(body.body).not.toMatch(SAVE_DISABLED);
});

test('a manager editing in the season sees the notice and an enabled «Guardar»', () => {
	const managerOptions = { ...seasonOptions, canBookVacationSeason: true };
	const body = withoutComments(
		render(QuoteForm, {
			props: {
				options: managerOptions,
				quote: savedQuote as never,
				cancelHref: '/cotizaciones',
				form: null
			}
		}).body
	);
	expect(body.replaceAll(/ svelte-\w+/g, '')).toContain(
		`<div class="notice notice--warning" role="alert">⚠ ${NOTICE} Puedes continuar igual.</div>`
	);
	expect(body).not.toContain(`${NOTICE}</p>`);
	expect(body).not.toMatch(SAVE_DISABLED);
});

test('Ventas editing an in-season saved quote sees neither', () => {
	const body = render(QuoteForm, {
		props: {
			options: seasonOptions,
			quote: savedQuote as never,
			cancelHref: '/cotizaciones',
			form: null
		}
	}).body;
	expect(body).not.toContain('temporada de vacaciones');
	expect(body).not.toMatch(SAVE_DISABLED);
});

test('the quote form has one product selector button and one search field', () => {
	const body = render(QuoteForm, {
		props: { options, quote: null, cancelHref: '/cotizaciones', form: null }
	}).body;
	expect(body.match(/<button[^>]*aria-keyshortcuts="Control\+K"/g)).toHaveLength(1);
	expect(body.match(/<input[^>]*aria-label="Buscar producto"/g)).toHaveLength(1);
});

test('the fields follow the order of the call: client, lugar, event date and días, products, the rest', () => {
	const body = render(QuoteForm, {
		props: { options, quote: null, cancelHref: '/cotizaciones', form: null }
	}).body;
	const markers = [
		'Buscar cliente',
		'Lugar del evento (opcional)',
		'id="event-date"',
		'id="rental-days"',
		'Buscar producto para agregar',
		'id="observations"'
	];
	const positions = markers.map((marker) => body.indexOf(marker));
	expect(positions.every((position) => -1 < position)).toBe(true);
	expect(positions).toEqual([...positions].sort((first, second) => first - second));
});
