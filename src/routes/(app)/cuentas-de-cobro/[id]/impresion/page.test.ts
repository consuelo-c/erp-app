import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import type { PrintedOrder, ReceivablePrintout } from '#lib/server/services/receivables.ts';
import Page from './+page@.svelte';

function orderOf(id: number, lineCount = 2): PrintedOrder {
	const items = Array.from({ length: lineCount }, (_, index) => ({
		product_id: index + 1,
		name: `Producto ${index + 1}`,
		qty: 1,
		list_price: 1000,
		unit_price: 1000,
		line_total: 1000
	}));
	return {
		id,
		items,
		itemsTotal: 1000 * lineCount,
		rentalDays: 1,
		discount: 0,
		transportCost: 0,
		orderTotal: 1000 * lineCount
	};
}

const base: ReceivablePrintout = {
	id: 4794,
	serviceDate: '2026-10-13',
	paymentTerms: 'Contado',
	client: {
		contactId: 7,
		name: 'Postobón S.A.',
		phone: '576045765100',
		whatsapp: null,
		documentId: '8909039395',
		address: 'Calle 52 #47-42, Medellín'
	},
	orders: [orderOf(1043)],
	total: 2000,
	paid: 0,
	balance: 2000,
	isVoid: false,
	signature: '',
	company: {
		COMPANY_NAME: 'Banquetes Consuelo C.',
		COMPANY_ADDRESS: 'Calle 38a #79-18, Medellín, Colombia',
		COMPANY_WHATSAPP: '573006113392'
	}
};

function printout(overrides: Partial<ReceivablePrintout> = {}) {
	const data = { printout: { ...base, ...overrides } };
	return render(Page, { props: { data } as never }).body;
}

function sheetsOf(body: string): string[] {
	return body.split('<article').slice(1);
}

test('one order: its date and client, numbered «1 de 1», with no block heading or «TOTAL A PAGAR»', () => {
	const body = printout();
	expect(sheetsOf(body)).toHaveLength(1);
	expect(body).toContain('Medellín, 13 de octubre de 2026');
	expect(body).toContain('CUENTA DE COBRO Nº 4794');
	expect(body).toContain('Remisión 1043');
	expect(body).toContain('NIT/C.C.');
	expect(body).toContain('Calle 52 #47-42, Medellín');
	expect(body).not.toContain('print-block__title');
	expect(body).not.toContain('TOTAL A PAGAR');
	expect(body).toContain('1 de 1');
});

test('an «Anulada» cuenta prints its title so, with no order block, «Concepto» or total', () => {
	const body = printout({ orders: [], total: 0, isVoid: true });
	expect(sheetsOf(body)).toHaveLength(1);
	expect(body).toContain('CUENTA DE COBRO Nº 4794 — ANULADA');
	expect(body).not.toContain('print-block');
	expect(body).not.toContain('Concepto:');
	expect(body).not.toContain('TOTAL');
	expect(body).toContain('Forma de pago:');
});

test('a cuenta that is not «Anulada» keeps its plain title', () => {
	expect(printout()).not.toContain('ANULADA');
});

test('an automatic document prints no «NIT/C.C.» line', () => {
	const body = printout({ client: { ...base.client, documentId: null } });
	expect(body).not.toContain('NIT/C.C.');
});

test('two orders: each block headed by number, then «TOTAL A PAGAR»', () => {
	const body = printout({ orders: [orderOf(1043), orderOf(1060)], total: 4000 });
	expect(body).toContain('Remisiones 1043 y 1060');
	expect(body).toMatch(/print-block__title[^>]*>Remisión 1043/);
	expect(body).toMatch(/print-block__title[^>]*>Remisión 1060/);
	expect(body).toMatch(/TOTAL A PAGAR<\/span><span[^>]*>\$4\.000/);
});

test('nothing paid prints as before: no «ABONOS», balance or amount in words', () => {
	const body = printout();
	for (const word of ['ABONOS', 'SALDO', 'Anticipo', 'Pagado', 'Saldo', 'pesos']) {
		expect(body).not.toContain(word);
	}
});

test('one order with an advance: «ABONOS» and «SALDO A PAGAR» follow its «TOTAL»', () => {
	const body = printout({ paid: 500, balance: 1500 });
	expect(body).toMatch(
		/>TOTAL<\/span><span[^>]*>\$2\.000<[\s\S]*>ABONOS<\/span><span[^>]*>\$500<[\s\S]*>SALDO A PAGAR<\/span><span[^>]*>\$1\.500</
	);
	expect(body.match(/ABONOS/g)).toHaveLength(1);
	expect(body).not.toContain('pesos');
});

test('several orders with a payment: the rows follow «TOTAL A PAGAR», not each order', () => {
	const orders = [orderOf(1043), orderOf(1060)];
	const body = printout({ orders, total: 4000, paid: 4500, balance: -500 });
	expect(body).toMatch(
		/TOTAL A PAGAR<\/span><span[^>]*>\$4\.000<[\s\S]*>ABONOS<\/span><span[^>]*>\$4\.500<[\s\S]*>SALDO A PAGAR<\/span><span[^>]*>−\$500</
	);
	expect(body.match(/ABONOS/g)).toHaveLength(1);
});

test("a single order's rows stay with its totals when the closing takes its own sheet", () => {
	const sheets = sheetsOf(printout({ orders: [orderOf(1043, 13)], paid: 500, balance: 12500 }));
	expect(sheets).toHaveLength(2);
	expect(sheets[0]).toMatch(/SUBTOTAL[\s\S]*ABONOS[\s\S]*SALDO A PAGAR/);
	expect(sheets[1]).not.toContain('ABONOS');
});

test('an «Anulada» cuenta with payments prints no totals, so no «ABONOS»', () => {
	const body = printout({ orders: [], total: 0, paid: 450000, balance: -450000, isVoid: true });
	expect(body).not.toContain('ABONOS');
	expect(body).not.toContain('SALDO');
});

test('three orders of 15 lines: two numbered sheets, the closing only on the last', () => {
	const orders = [orderOf(1043, 15), orderOf(1060, 15), orderOf(1072, 15)];
	const sheets = sheetsOf(printout({ orders, total: 45000 }));
	expect(sheets).toHaveLength(2);
	expect(sheets[0]).toContain('CUENTA DE COBRO Nº 4794');
	expect(sheets[0]).toContain('1 de 2');
	expect(sheets[1]).toContain('CUENTA DE COBRO Nº 4794');
	expect(sheets[1]).toContain('2 de 2');
	for (const closing of ['TOTAL A PAGAR', 'Bancolombia', 'RÉGIMEN SIMPLIFICADO', 'signature']) {
		expect(sheets[0]).not.toContain(closing);
		expect(sheets[1]).toContain(closing);
	}
});

test('a block split across sheets prints its totals under its last line', () => {
	const orders = [orderOf(1043, 15), orderOf(1060, 15), orderOf(1072, 15)];
	const sheets = sheetsOf(printout({ orders, total: 45000 }));
	expect(sheets[0].match(/>TOTAL</g)).toHaveLength(1);
	expect(sheets[1].match(/>TOTAL</g)).toHaveLength(2);
	expect(sheets[1]).toMatch(/Producto 15[\s\S]*SUBTOTAL/);
});

test("a single order's totals stay with its last line when the closing takes its own sheet", () => {
	const sheets = sheetsOf(printout({ orders: [orderOf(1043, 30)] }));
	expect(sheets).toHaveLength(2);
	expect(sheets[0]).toContain('SUBTOTAL');
	expect(sheets[1]).not.toContain('SUBTOTAL');
	expect(sheets[1]).toContain('Bancolombia');
});

test('one contact line: the phone, the username without one, or a blank «Teléfono»', () => {
	const both = printout({ client: { ...base.client, whatsapp: 'mayc47' } });
	expect(both).toMatch(/>Teléfono<\/span><span[^>]*>604 576 5100</);
	expect(both).not.toContain('WhatsApp');
	const username = printout({ client: { ...base.client, phone: null, whatsapp: 'mayc47' } });
	expect(username).toMatch(/>WhatsApp<\/span><span[^>]*>@mayc47</);
	expect(username).not.toContain('Teléfono');
	const neither = printout({ client: { ...base.client, phone: null } });
	expect(neither).toMatch(/>Teléfono<\/span><span[^>]*><\/span>/);
});

test("the cuenta de cobro's header reads the company's address and bare WhatsApp, no phone", () => {
	const body = printout();
	expect(body).toMatch(
		/<div class="print-small[^"]*">Calle 38a #79-18, Medellín, Colombia · 300 611 3392<\/div>/
	);
	expect(body).not.toContain('604 411 44 29');
});

const SIGNATURE = 'data:image/png;base64,c2lnbmVk';

test('the signature prints on the bank-account line, above the legal texts, and nowhere else', () => {
	const body = printout({ signature: SIGNATURE });
	expect(body.match(/<img[^>]*class="signature__image/g)).toHaveLength(1);
	expect(body).toMatch(
		/Consuelo E\. Cifuentes V\.[\s\S]*src="data:image\/png;base64,c2lnbmVk"[\s\S]*Extienda todos los cheques/
	);
});

test('an «Anulada» cuenta, or none uploaded, prints the signature line empty', () => {
	expect(printout({ signature: SIGNATURE, orders: [], total: 0, isVoid: true })).not.toContain(
		'signature__image'
	);
	const body = printout();
	expect(body).not.toContain('signature__image');
	expect(body).toContain('class="signature signature--payment');
});

test('the empty signature line at the bottom of the page is gone', () => {
	const body = printout({ signature: SIGNATURE });
	expect(body.match(/class="signature /g)).toHaveLength(1);
	expect(body).toMatch(/signature[\s\S]*Extienda todos[\s\S]*Calle 38a #79-18/);
});

test('the toolbar offers «Descargar PDF» next to «Imprimir»', () => {
	const body = printout();
	expect(body).toMatch(/Descargar PDF[\s\S]*Imprimir/);
});
