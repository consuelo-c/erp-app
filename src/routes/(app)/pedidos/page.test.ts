import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import { searchFormLayout } from '$lib/test-html';
import type { OrderPage, OrderSummary } from '$lib/server/services/orders';
import Page from './+page.svelte';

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

function listOf(orders: OrderSummary[], filters: OrderPage['filters']): string {
	const data = { orders, total: orders.length, pageCount: 1, filters };
	return render(Page, { props: { data } as never }).body.replaceAll(/<!--[^>]*-->/g, '');
}

const ORIGIN_SLOT =
	/<div class="screen__action"><p[^>]*>Un pedido se crea al convertir una cotización\.<\/p>\s*<a href="\/cotizaciones" class="btn btn--secondary[^"]*">Ver cotizaciones<\/a>\s*<a href="\/cotizaciones\/nueva" class="btn [^"]*">Nueva cotización<\/a><\/div>/;

test('with orders, the action slot says where an order comes from and links to the quotes', () => {
	expect(listOf([order], THIS_WEEK)).toMatch(ORIGIN_SLOT);
});

test('with none matching the filters, the slot is still there', () => {
	expect(listOf([], THIS_WEEK)).toMatch(ORIGIN_SLOT);
});

test('the empty list shows only «Aún no hay pedidos.» above the slot', () => {
	const body = listOf([], NO_FILTERS);
	expect(body).toMatch(/Aún no hay pedidos\.<\/p>\s*<\/div>/);
	expect(body.match(/Un pedido se crea al convertir una cotización\./g)).toHaveLength(1);
	expect(body).toMatch(ORIGIN_SLOT);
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
		endsWithSubmit: true,
		hasAutoSubmit: false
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
