import { render } from 'svelte/server';
import { expect, test, vi } from 'vitest';
import { searchFormLayout, withoutComments } from '#lib/test-html.ts';
import type { OrderPage, OrderSummary } from '#lib/server/services/orders.ts';
import Page from './+page.svelte';

vi.mock('$app/state', () => ({
	page: { url: new URL('http://localhost/pedidos?texto=luz&pagina=2') }
}));

const order: OrderSummary = {
	id: 1052,
	clientName: 'Luz Marina Restrepo',
	eventDate: '2026-10-17',
	status: 'CONFIRMED',
	hasIncident: false,
	deliveryMethod: 'COMPANY_DELIVERY',
	orderTotal: 250000,
	balanceDue: 0,
	receivableId: null,
	hasNotes: false,
	deliveryDate: '2026-10-16',
	deliveryTime: '08:00',
	isDeliveryTimeSet: false
};

const THIS_WEEK: OrderPage['filters'] = { from: '2026-10-12', to: '2026-10-18', page: 1 };
const NO_FILTERS: OrderPage['filters'] = { page: 1 };

function listOf(orders: OrderSummary[], filters: OrderPage['filters'], hasRecords = true): string {
	const data = { orders, hasRecords, total: orders.length, pageCount: 1, filters };
	return withoutComments(render(Page, { props: { data } as never }).body);
}

const ACTION =
	/<a class="list-action[^"]*" href="\/cotizaciones\/nueva"[^>]*>[\s\S]*?Nueva cotización<\/span><\/a>/;
const ORIGIN = 'Un pedido se crea al convertir';

function expectHeaderAction(body: string) {
	expect(body).toMatch(ACTION);
	expect(body).not.toContain('screen__action');
	expect(body).not.toContain('Ver cotizaciones');
	expect(body.indexOf('Nueva cotización')).toBeLessThan(body.indexOf('<main'));
	expect(body.indexOf(ORIGIN)).toBeLessThan(body.indexOf('<main'));
	expect(body).not.toContain('origin');
	expect(body).not.toMatch(/<p[^>]*>\s*Un pedido se crea/);
	expect(body).toMatch(/aria-label="Un pedido se crea al convertir una cotización"/);
	expect(body.indexOf('aria-label="Un pedido')).toBeLessThan(body.indexOf('Nueva cotización'));
}

test('with orders, «Nueva cotización» sits in the header and the origin line under the title', () => {
	expectHeaderAction(listOf([order], THIS_WEEK));
});

test('with none matching the filters, the header action is still there', () => {
	expectHeaderAction(listOf([], THIS_WEEK));
});

test('the empty list shows only «Aún no hay pedidos.» with the header action', () => {
	const body = listOf([], NO_FILTERS, false);
	expect(body).toContain('Aún no hay pedidos.');
	expect(body).not.toContain('<form');
	expectHeaderAction(body);
});

test('orders that the week hides still show the form and say no order matches', () => {
	const body = listOf([], THIS_WEEK);
	expect(body).toContain('Ningún pedido coincide con estos filtros.');
	expect(body).not.toContain('Aún no hay pedidos.');
	expect(body).toContain('<form');
});

test('no «Nuevo pedido»', () => {
	expect(listOf([order], NO_FILTERS)).not.toContain('Nuevo pedido');
});

test('one GET form, always visible: the dates, then the text and «Solo con novedad», «Buscar» last', () => {
	const body = listOf([order], { ...THIS_WEEK, text: 'luz', hasIncident: true });
	expect(body).toMatch(/<form[^>]*method="GET"/);
	expect(searchFormLayout(body)).toEqual({
		rows: [['Desde', 'Hasta'], ['Nombre, teléfono, usuario (WA) o número']],
		endsWithSubmit: true
	});
	expect(body).toMatch(/name="texto"[^>]*value="luz"/);
	expect(body).toMatch(/name="desde"[^>]*value="2026-10-12"/);
	expect(body).toMatch(/name="hasta"[^>]*value="2026-10-18"/);
	expect(body).toMatch(/name="novedad"[^>]*value="1"[^>]*checked/);
	expect(body).not.toContain('bottom-sheet');
	expect(body).not.toContain('name="entrega"');
	expect(body).not.toContain('name="estado"');
});

test('cleared dates are posted empty, and one «Ver todos» clears them, never repeated in the empty state', () => {
	const cleared = listOf([order], NO_FILTERS);
	expect(cleared).toMatch(/name="desde"[^>]*value=""/);
	for (const body of [listOf([order], THIS_WEEK), listOf([], THIS_WEEK)]) {
		expect(body).toMatch(
			/class="search-form__all-dates[^"]*" href="\?texto=luz&amp;desde=&amp;hasta="[^>]*>\s*Ver todos\s*</
		);
		expect(body.match(/Ver todos/g)).toHaveLength(1);
		expect(body).not.toContain('Todas las fechas');
	}
});

test("«Entrega» shows the date with its Franja, or the driver's hora, on the rows only", () => {
	const rows = (orders: OrderSummary[]) => listOf(orders, THIS_WEEK).split('<tbody')[1];
	expect(rows([order])).toMatch(/>Vie 16 oct/);
	expect(rows([{ ...order, deliveryTime: '10:30', isDeliveryTimeSet: true }])).toContain('10:30');
	expect(rows([{ ...order, deliveryTime: null }])).toContain('Sin hora');
});

test('«Tiene notas» marks only the orders with a nota, on the card and the row', () => {
	const body = listOf(
		[
			{ ...order, hasNotes: true },
			{ ...order, id: 1053 }
		],
		THIS_WEEK
	);
	expect(body.match(/role="img" aria-label="Tiene notas"/g)).toHaveLength(2);
	expect(body).toContain('/icons.svg#sticky-note');
	expect(listOf([order], THIS_WEEK)).not.toContain('Tiene notas');
});

function headerOf(body: string, label: string): string {
	const header = body.match(
		new RegExp(`<th[^>]*>(?:(?!</th>)[\\s\\S])*?${label}(?:(?!</th>)[\\s\\S])*?</th>`)
	);
	return header?.[0] ?? '';
}

test('every column with an order is a sort link; with no sort, Evento is active, latest first', () => {
	const body = listOf([order], THIS_WEEK);
	expect(headerOf(body, 'Evento')).toMatch(/aria-sort="descending"/);
	expect(headerOf(body, 'Evento')).toContain('href="?texto=luz&amp;orden=date&amp;dir=asc"');
	expect(headerOf(body, '#')).not.toContain('aria-sort');
	expect(headerOf(body, '#')).toContain('href="?texto=luz&amp;orden=id&amp;dir=asc"');
	expect(headerOf(body, 'Estado')).toContain('href="?texto=luz&amp;orden=status&amp;dir=asc"');
	for (const [label, column] of [
		['Cliente', 'client'],
		['Entrega', 'delivery'],
		['Método', 'method'],
		['Total', 'total'],
		['Saldo', 'balance']
	]) {
		expect(headerOf(body, label)).toContain(`href="?texto=luz&amp;orden=${column}&amp;dir=asc"`);
	}
});

test('the chosen sort is the active header, its link flips it, and the form keeps it', () => {
	const body = listOf([order], { ...THIS_WEEK, sort: 'id', direction: 'asc' });
	expect(headerOf(body, '#')).toMatch(/aria-sort="ascending"/);
	expect(headerOf(body, '#')).toContain('href="?texto=luz&amp;orden=id&amp;dir=desc"');
	expect(headerOf(body, 'Evento')).not.toContain('aria-sort');
	expect(body).toMatch(/<input type="hidden" name="orden" value="id"/);
	expect(body).toMatch(/<input type="hidden" name="dir" value="asc"/);
	expect(listOf([order], THIS_WEEK)).not.toContain('type="hidden"');
});

test('Saldo reads Pagado at 0, A favor when negative, CC Nº on a cuenta, else the amount, on rows and cards', () => {
	const body = listOf(
		[
			{ ...order, id: 1, balanceDue: 0 },
			{ ...order, id: 2, balanceDue: -50000 },
			{ ...order, id: 3, balanceDue: 120000, receivableId: 1250 },
			{ ...order, id: 4, balanceDue: 120000 },
			{ ...order, id: 5, balanceDue: 0, status: 'CANCELLED' },
			{ ...order, id: 6, balanceDue: -30000, status: 'CANCELLED' }
		],
		THIS_WEEK
	);
	const rows = body.split('<tbody')[1];
	const cards = body.split('<tbody')[0];
	expect(rows.match(/>\s*Pagado\s*</g)).toHaveLength(2);
	expect(rows).toMatch(/>\s*A favor \$\s?50\.000\s*</);
	expect(rows).toMatch(/>\s*A favor \$\s?30\.000\s*</);
	expect(rows).toMatch(/>\s*CC Nº 1250\s*</);
	expect(rows).toMatch(/>\s*\$\s?120\.000\s*</);
	expect(cards.match(/>Pagado</g)).toHaveLength(2);
	expect(cards).toMatch(/>Saldo a favor \$\s?50\.000</);
	expect(cards).toMatch(/>CC Nº 1250</);
	expect(cards).toMatch(/>Saldo \$\s?120\.000</);
});

test('the callout links «una cotización» to Cotizaciones', () => {
	expect(listOf([order], NO_FILTERS)).toMatch(
		/Un pedido se crea al convertir\s*<a [^>]*href="\/cotizaciones"[^>]*>una cotización<\/a\s*>\./
	);
});

test('the count line shows only the count', () => {
	const body = listOf([order], THIS_WEEK);
	expect(body).toContain('1 pedido');
	expect(body).not.toContain('Filtros guardados');
	expect(body).not.toMatch(/<a [^>]*href="\?limpiar"[^>]*>Limpiar<\/a>/);
	expect(body).toMatch(/>Limpiar filtros</);
});

test('the table reads # | Cliente | Evento | Estado | Entrega | Método | Total | Saldo', () => {
	const body = listOf([order], THIS_WEEK);
	const headings = [...body.matchAll(/<th[^>]*>(?:<a[^>]*>)?([^<]+)/g)].map(([, text]) =>
		text.trim()
	);
	expect(headings).toEqual([
		'#',
		'Cliente',
		'Evento',
		'Estado',
		'Entrega',
		'Método',
		'Total',
		'Saldo'
	]);
});

test('each delivery method is an icon named by its title and accessible name', () => {
	const rows = listOf(
		[
			order,
			{ ...order, id: 2, deliveryMethod: 'CLIENT_PICKUP' },
			{ ...order, id: 3, deliveryMethod: 'EXTERNAL_CARRIER' }
		],
		THIS_WEEK
	).split('<tbody')[1];
	for (const label of ['Entrega la empresa', 'Recoge el cliente', 'Transportador externo']) {
		expect(rows).toMatch(new RegExp(`role="img" aria-label="${label}" title="${label}"`));
		expect(rows).not.toMatch(new RegExp(`>\\s*${label}\\s*<`));
	}
});

test('a Franja is an icon with a label, an exact hora stays as text', () => {
	const rows = (orders: OrderSummary[]) => listOf(orders, THIS_WEEK).split('<tbody')[1];
	expect(rows([order])).toMatch(/role="img" aria-label="Por la mañana" title="Por la mañana"/);
	expect(rows([{ ...order, deliveryTime: '14:00' }])).toMatch(
		/role="img" aria-label="Por la tarde" title="Por la tarde"/
	);
	const exact = rows([{ ...order, deliveryTime: '10:30', isDeliveryTimeSet: true }]);
	expect(exact).toContain('10:30');
	expect(exact).not.toContain('aria-label="Por la');
});

test('the Estado cell keeps the status, «Con novedad» and the notes mark', () => {
	const rows = listOf([{ ...order, hasIncident: true, hasNotes: true }], THIS_WEEK).split(
		'<tbody'
	)[1];
	expect(rows).toContain('Con novedad');
	expect(rows).toContain('aria-label="Tiene notas"');
});
