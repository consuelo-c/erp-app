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
	hasNotes: false
};

const THIS_WEEK: OrderPage['filters'] = { from: '2026-10-12', to: '2026-10-18', page: 1 };
const NO_FILTERS: OrderPage['filters'] = { page: 1 };

function listOf(
	orders: OrderSummary[],
	filters: OrderPage['filters'],
	hasRestoredFilters = false
): string {
	const data = { orders, total: orders.length, pageCount: 1, filters, hasRestoredFilters };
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
	expect(body.match(/Un pedido se crea al convertir/g)).toHaveLength(1);
	expect(body.indexOf(ORIGIN)).toBeLessThan(body.indexOf('<main'));
}

test('with orders, «Nueva cotización» sits in the header and the origin line under the title', () => {
	expectHeaderAction(listOf([order], THIS_WEEK));
});

test('with none matching the filters, the header action is still there', () => {
	expectHeaderAction(listOf([], THIS_WEEK));
});

test('the empty list shows only «Aún no hay pedidos.» with the header action', () => {
	const body = listOf([], NO_FILTERS);
	expect(body).toMatch(/Aún no hay pedidos\.<\/p>\s*<\/div>/);
	expectHeaderAction(body);
});

test('no «Nuevo pedido»', () => {
	expect(listOf([order], NO_FILTERS)).not.toContain('Nuevo pedido');
});

test('one GET form, always visible: the dates first, the text and «Solo con novedad», «Buscar» last', () => {
	const body = listOf([order], { ...THIS_WEEK, text: 'luz', hasIncident: true });
	expect(body).toMatch(/<form[^>]*method="GET"/);
	expect(searchFormLayout(body)).toEqual({
		rows: [
			['Desde', 'Hasta'],
			['Nombre, teléfono, usuario (WA) o número', 'Novedad']
		],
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

test('cleared dates are posted empty, and «Ver todos» clears them', () => {
	const cleared = listOf([order], NO_FILTERS);
	expect(cleared).toMatch(/name="desde"[^>]*value=""/);
	expect(listOf([], THIS_WEEK)).toContain('href="/pedidos?desde=&amp;hasta="');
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

test('#, Evento and Estado are sort links; with no sort, Evento is active, latest first', () => {
	const body = listOf([order], THIS_WEEK);
	expect(headerOf(body, 'Evento')).toMatch(/aria-sort="descending"/);
	expect(headerOf(body, 'Evento')).toContain('href="?texto=luz&amp;orden=date&amp;dir=asc"');
	expect(headerOf(body, '#')).not.toContain('aria-sort');
	expect(headerOf(body, '#')).toContain('href="?texto=luz&amp;orden=id&amp;dir=asc"');
	expect(headerOf(body, 'Estado')).toContain('href="?texto=luz&amp;orden=status&amp;dir=asc"');
	for (const label of ['Cliente', 'Método de entrega', 'Total', 'Saldo']) {
		expect(headerOf(body, label)).not.toContain('<a');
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

test('the hint links «una cotización» to Cotizaciones', () => {
	expect(listOf([order], NO_FILTERS)).toMatch(
		/Un pedido se crea al convertir\s*<a [^>]*href="\/cotizaciones"[^>]*>una cotización<\/a\s*>\./
	);
});

test('«Filtros guardados · Limpiar» shows on the count line only when the filters were restored', () => {
	const restored = listOf([order], THIS_WEEK, true);
	expect(restored).toContain('Filtros guardados');
	expect(restored).toMatch(/href="\?limpiar"/);
	expect(restored.indexOf('1 pedido')).toBeLessThan(restored.indexOf('Filtros guardados'));
	expect(listOf([order], THIS_WEEK)).not.toContain('Filtros guardados');
});
