import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import type { QuotePrintout } from '$lib/server/services/quotes';
import Page from './+page@.svelte';

const company = {
	COMPANY_NAME: 'Banquetes Consuelo C',
	COMPANY_ADDRESS: 'Calle 38a #79-18, Medellín, Colombia',
	COMPANY_WHATSAPP: '573006113392'
};

function itemsOf(count: number) {
	return Array.from({ length: count }, (_, index) => ({
		product_id: index + 1,
		name: `Producto ${index + 1}`,
		qty: 1,
		list_price: 1000,
		unit_price: 1000,
		line_total: 1000
	}));
}

const quote = {
	id: 12,
	state: 'VALID',
	clientId: 1,
	orderId: null,
	client: { name: 'Postobón S.A.', phone: '576045765100', whatsapp: null },
	eventDate: null,
	validUntil: '2026-12-03',
	rentalDays: 1,
	items: itemsOf(3),
	itemsTotal: 3000,
	discount: 0,
	discountPercent: null,
	transportCost: null,
	transportedBy: 'COMPANY',
	quoteTotal: 3000,
	address1: null,
	address2: null,
	observations: 'Precios incluyen montaje y desmontaje',
	createdAt: 1793736000
} satisfies QuotePrintout['quote'];

function printout(overrides: Partial<QuotePrintout> = {}) {
	const data = { printout: { quote, document: '8909039395', company, ...overrides } };
	return render(Page, { props: { data } as never }).body;
}

// Each sheet, from its own `<article>` to the next.
function sheetsOf(body: string): string[] {
	return body.split('<article').slice(1);
}

test('30 lines print on two sheets, each titled and numbered; observaciones and totals only on the last', () => {
	const sheets = sheetsOf(printout({ quote: { ...quote, items: itemsOf(30) } }));
	expect(sheets).toHaveLength(2);
	expect(sheets[0]).toContain('Cotización #12');
	expect(sheets[0]).toContain('1 de 2');
	expect(sheets[0]).not.toContain('Subtotal');
	expect(sheets[0]).not.toContain(quote.observations);
	expect(sheets[1]).toContain('Cotización #12');
	expect(sheets[1]).toContain('2 de 2');
	expect(sheets[1]).toContain('Subtotal');
	expect(sheets[1]).toContain(quote.observations);
	expect(sheets[1]).toContain('Observaciones para el cliente');
	expect(sheets[1]).not.toContain('Notas');
});

test('a 15-line quote prints on one sheet, «1 de 1», with its totals', () => {
	const sheets = sheetsOf(printout({ quote: { ...quote, items: itemsOf(15) } }));
	expect(sheets).toHaveLength(1);
	expect(sheets[0]).toContain('1 de 1');
	expect(sheets[0]).toContain('Producto 15');
	expect(sheets[0]).toContain('Subtotal');
});

test('quote #4, 20 lines and two lines of observaciones, prints on one sheet', () => {
	const observations =
		'Cotización de prueba con 20 productos distintos, para revisar las impresiones.';
	const sheets = sheetsOf(printout({ quote: { ...quote, items: itemsOf(20), observations } }));
	expect(sheets).toHaveLength(1);
	expect(sheets[0]).toContain('Producto 20');
	expect(sheets[0]).toContain(observations);
	expect(sheets[0]).toContain('Subtotal');
});

test('observaciones long enough to fill the left column send the totals to a second sheet', () => {
	const observations = 'Precios incluyen montaje y desmontaje. '.repeat(16);
	const sheets = sheetsOf(printout({ quote: { ...quote, items: itemsOf(20), observations } }));
	expect(sheets).toHaveLength(2);
	expect(sheets[1]).toContain('Subtotal');
});

test('«por acordar» prints as such, with «Total sin transporte»; a priced one prints «Total»', () => {
	expect(printout()).toMatch(/Transporte<\/span>\s*<span>Por acordar/);
	expect(printout()).toContain('Total sin transporte');
	const priced = printout({ quote: { ...quote, transportCost: 0 } });
	expect(priced).toMatch(/Transporte<\/span>\s*<span>\$0/);
	expect(priced).not.toContain('Total sin transporte');
});

test('the document prints under «NIT / C.C.», and nothing in its place when there is none', () => {
	expect(printout()).toMatch(/NIT \/ C\.C\.<\/span><span>8909039395/);
	expect(printout({ document: null })).not.toContain('NIT / C.C.');
});

test('the event date and «Lugar del evento» print only when set', () => {
	expect(printout()).not.toContain('Evento');
	expect(printout()).not.toContain('Lugar del evento');
	const set = {
		eventDate: '2026-12-12',
		address1: 'Hacienda Fizebad',
		address2: 'Salón principal'
	};
	const body = printout({ quote: { ...quote, ...set } });
	expect(body).toContain('Evento');
	expect(body).toMatch(/Hacienda Fizebad[\s\S]*Salón principal/);
});

test('no signature, deposit, payments or terms', () => {
	const body = printout();
	for (const absent of ['Recibí', 'Depósito', 'Pagado', 'Saldo', 'Términos']) {
		expect(body).not.toContain(absent);
	}
});

test('one contact line: the phone, the username without one, or a blank «Teléfono»', () => {
	const withBoth = { ...quote, client: { ...quote.client, whatsapp: 'mayc47' } };
	const both = printout({ quote: withBoth });
	expect(both).toContain('<span>Teléfono</span><span>604 576 5100</span>');
	expect(both).not.toContain('WhatsApp');
	const onlyUsername = { ...quote, client: { ...quote.client, phone: null, whatsapp: 'mayc47' } };
	const username = printout({ quote: onlyUsername });
	expect(username).toContain('<span>WhatsApp</span><span>@mayc47</span>');
	expect(username).not.toContain('Teléfono');
	const neither = { ...quote, client: { ...quote.client, phone: null } };
	expect(printout({ quote: neither })).toContain('<span>Teléfono</span><span></span>');
});

test('the toolbar offers «Volver» and «Imprimir», and the sheet prints unturned', () => {
	const { head, body } = render(Page, {
		props: { data: { printout: { quote, document: null, company } } } as never
	});
	expect(body).toMatch(/Volver a la cotización[\s\S]*Imprimir/);
	expect(body).not.toContain('Vertical');
	expect(head).not.toContain('page-orientation');
});

test('one sheet is numbered «1 de 1», and «Productos» counts the lines', () => {
	const body = printout();
	expect(body).toContain('1 de 1');
	expect(body).toContain('<span>Productos</span><span>3</span>');
});

test('the sheets print on a portrait letter page with no margin', () => {
	const data = { printout: { quote, document: null, company } };
	const { head } = render(Page, { props: { data } as never });
	expect(head).toMatch(/@page\s*\{\s*size:\s*letter;\s*margin:\s*0;?\s*\}/);
});

test("the header reads the company's address and bare WhatsApp, no phone", () => {
	const body = printout();
	expect(body).toContain(
		'<div class="print-small">Calle 38a #79-18, Medellín, Colombia · 300 611 3392</div>'
	);
	expect(body).not.toContain('WhatsApp');
});

test('«Entrega» prints who moves the products: the company to the event, or the client at the warehouse', () => {
	expect(printout()).toContain(
		'<div class="print-row"><span>Entrega</span><span>Entrega y recogida en su evento</span></div>'
	);
	const byClient = printout({ quote: { ...quote, transportedBy: 'CLIENT' } });
	expect(byClient).toContain(
		'<div class="print-row"><span>Entrega</span><span>Recoge y devuelve en la bodega</span></div>'
	);
});
