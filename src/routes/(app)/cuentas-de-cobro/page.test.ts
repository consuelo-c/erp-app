import { render } from 'svelte/server';
import { expect, test, vi } from 'vitest';
import { createFixture, MANAGER, SALES } from '#lib/server/db/fixture.ts';
import { useTestEnvironment } from '#lib/server/test-workers.ts';
import { cancelOrder } from '#lib/server/services/orders.ts';
import { recordReceivablePayment } from '#lib/server/services/receivables.ts';
import { getTodaysDate } from '#lib/datetime.ts';
import { load } from './+page.server';
import type { ReceivablePage, ReceivableSummary } from '#lib/server/services/receivables.ts';
import { searchFormLayout, withoutComments } from '#lib/test-html.ts';
import Page from './+page.svelte';

vi.mock('$app/state', () => ({
	page: { url: new URL('http://localhost/cuentas-de-cobro?pendiente=1') }
}));

const receivable: ReceivableSummary = {
	id: 1250,
	clientName: 'Postobón S.A.',
	serviceDate: '2026-10-14',
	total: 480000,
	balance: 480000,
	isVoid: false,
	isInAccounting: false
};

function listOf(
	filters: ReceivablePage['filters'],
	receivables = [receivable],
	hasRecords = true
): string {
	const data = { receivables, hasRecords, total: receivables.length, pageCount: 1, filters };
	return withoutComments(render(Page, { props: { data } as never }).body);
}

test('one GET form, always visible: Desde–Hasta first, then the text and «Con saldo pendiente», «Buscar» last', () => {
	const html = listOf({ page: 1, text: 'postobón', hasBalance: true, from: '2026-11-01' });
	expect(html).toMatch(/<form class="search-form[^"]*" method="GET"/);
	expect(html.match(/<form/g)).toHaveLength(1);
	expect(searchFormLayout(html)).toEqual({
		rows: [
			['Desde', 'Hasta'],
			['Nombre, teléfono, usuario (WA) o número', 'Saldo']
		],
		endsWithSubmit: true
	});
	expect(html).toContain('placeholder="Ej. Postobón, 604 576 o 1250"');
	expect(html).toMatch(/name="texto"[^>]*value="postobón"/);
	expect(html).toMatch(/<input[^>]*name="pendiente"[^>]*checked/);
	expect(html).toMatch(/name="desde"[^>]*value="2026-11-01"/);
	expect(html).not.toContain('search-button');
	expect(html).not.toContain('sheet');
});

test('the applied filters still read under the form', () => {
	const html = listOf({ page: 1, text: 'postobón', hasBalance: true });
	expect(html).toContain('1 cuenta de cobro · Búsqueda: postobón · Con saldo pendiente');
});

test('the range reads under the form, and with no match «Ver todas» clears the saved filters', () => {
	expect(listOf({ page: 1, from: '2026-11-01', to: '2026-11-30' })).toContain(
		'1 cuenta de cobro · 1 – 30 nov 2026'
	);
	expect(listOf({ page: 1, from: '2026-11-01' })).toContain('Desde ');
	expect(listOf({ page: 1, to: '2026-11-30' })).toContain('Hasta ');
	const none = listOf({ page: 1, from: '2026-11-01' }, []);
	expect(none).toContain('Ninguna cuenta de cobro coincide');
	expect(none).toMatch(/href="\/cuentas-de-cobro\?limpiar"/);
});

test('with no cuentas at all, no form', () => {
	const html = listOf({ page: 1 }, [], false);
	expect(html).toContain('Aún no hay cuentas de cobro.');
	expect(html).not.toContain('<form');
});

test('the date column reads «Fecha del servicio», in the table and in the mobile cards', () => {
	const html = listOf({ page: 1 });
	expect(html).toMatch(/<th[^>]*>\s*<a[^>]*>Fecha del servicio<svg/);
	expect(html).not.toContain('Fecha de emisión');
	expect(html.match(/14 oct 2026/g)).toHaveLength(2);
});

function headerOf(body: string, label: string): string {
	const header = body.match(
		new RegExp(`<th[^>]*>(?:(?!</th>)[\\s\\S])*?${label}(?:(?!</th>)[\\s\\S])*?</th>`)
	);
	return header?.[0] ?? '';
}

test('every column with an order is a sort link; with no sort, Nº is active, newest first', () => {
	const html = listOf({ page: 1 });
	expect(headerOf(html, 'Nº')).toMatch(/aria-sort="descending"/);
	expect(headerOf(html, 'Fecha del servicio')).not.toContain('aria-sort');
	expect(headerOf(html, 'Fecha del servicio')).toContain(
		'href="?pendiente=1&amp;orden=date&amp;dir=asc"'
	);
	expect(headerOf(html, 'Nº')).toContain('href="?pendiente=1&amp;orden=id&amp;dir=asc"');
	for (const [label, column] of [
		['Cliente', 'client'],
		['Total', 'total'],
		['Saldo', 'balance'],
		['Estado', 'status']
	]) {
		expect(headerOf(html, label)).toContain(`href="?pendiente=1&amp;orden=${column}&amp;dir=asc"`);
	}
});

test('the chosen sort is the active header, its link flips it, and the form keeps it', () => {
	const html = listOf({ page: 1, sort: 'id', direction: 'desc' });
	expect(headerOf(html, 'Nº')).toMatch(/aria-sort="descending"/);
	expect(headerOf(html, 'Nº')).toContain('href="?pendiente=1&amp;orden=id&amp;dir=asc"');
	expect(headerOf(html, 'Fecha del servicio')).not.toContain('aria-sort');
	expect(html).toMatch(/<input type="hidden" name="orden" value="id"/);
	expect(html).toMatch(/<input type="hidden" name="dir" value="desc"/);
});

test('no pencil column; a cuenta en contabilidad shows a lock marker, not a badge, on its row and phone row', () => {
	const html = listOf({ page: 1 }, [
		{ ...receivable, id: 1250, isInAccounting: true },
		{ ...receivable, id: 1251, isInAccounting: false }
	]);
	expect(html).not.toContain('icons.svg#edit');
	expect(html).not.toContain('/editar');
	expect(html).not.toContain('aria-label="Editar"');
	expect(html.match(/aria-label="En contabilidad"/g)).toHaveLength(2);
	expect(html).not.toMatch(/badge[^>]*>\s*En contabilidad/);
});

test('a phone card has the client on the left and «Saldo $X» on the right, in one link', () => {
	const html = listOf({ page: 1 });
	const [phone] = html.split('<table');
	expect(phone).toMatch(
		/<a[^>]*href="\/cuentas-de-cobro\/1250"[^>]*>Postobón S\.A\.<\/a>[\s\S]*?Saldo \$480\.000/
	);
});

test('«Nueva cuenta de cobro» opens the bare picker, with the list or without cuentas', () => {
	for (const html of [listOf({ page: 1 }), listOf({ page: 1 }, [])]) {
		expect(html).toMatch(
			/<a[^>]*href="\/cuentas-de-cobro\/nueva"[^>]*>[\s\S]*?Nueva cuenta de cobro/
		);
	}
});

test('each cuenta carries one badge, Pendiente, Pagada or Anulada, and a lock marker when en contabilidad', async () => {
	const fixture = createFixture();
	useTestEnvironment({ DB: fixture.db });
	const product = await fixture.product({ rental_price: '50000' });
	const lines = { order_items: [{ product_id: product, qty: 2, unit_price: 50_000 }] };
	const client = await fixture.contact({ full_name: 'Cliente Pendiente' });
	const pending = await fixture.receivable([
		await fixture.order({ ...lines, client_id: client, event_date: '2099-01-10' })
	]);
	const paidClient = await fixture.contact({ full_name: 'Cliente Saldado' });
	const paid = await fixture.receivable([
		await fixture.order({ ...lines, client_id: paidClient, event_date: '2099-01-10' })
	]);
	await recordReceivablePayment(
		fixture.db,
		{ id: String(paid), payment_method: 'CASH', amount: '100.000', movement_date: getTodaysDate() },
		SALES
	);
	const voidClient = await fixture.contact({ full_name: 'Cliente Anulado' });
	const voidOrder = await fixture.order({
		...lines,
		client_id: voidClient,
		event_date: '2099-01-10'
	});
	await fixture.receivable([voidOrder]);
	await cancelOrder(fixture.db, { id: voidOrder, reason: 'Canceló' }, MANAGER);
	const oldClient = await fixture.contact({ full_name: 'Cliente Antiguo' });
	await fixture.receivable([
		await fixture.order({ ...lines, client_id: oldClient, event_date: '2020-01-10' })
	]);
	const event = {
		locals: { user: SALES },
		cookies: { get: () => undefined, set: () => {}, delete: () => {} },
		url: new URL('http://localhost/cuentas-de-cobro')
	};
	const data = await load(event as never);
	const html = withoutComments(render(Page, { props: { data } as never }).body);
	const rowOf = (name: string) => {
		const found = html.match(new RegExp(`<tr[^>]*>(?:(?!</tr>)[\\s\\S])*?${name}[\\s\\S]*?</tr>`));
		return found?.[0] ?? '';
	};
	expect(pending).toBeGreaterThan(0);
	expect(rowOf('Cliente Pendiente')).toContain('Pendiente');
	expect(rowOf('Cliente Saldado')).toContain('Pagada');
	expect(rowOf('Cliente Anulado')).toContain('Anulada');
	expect(rowOf('Cliente Anulado').match(/Anulada/g)).toHaveLength(1);
	expect(rowOf('Cliente Saldado').match(/Pagad[oa]/g)).toHaveLength(1);
	expect(rowOf('Cliente Antiguo')).toContain('En contabilidad');
	expect(rowOf('Cliente Antiguo')).not.toMatch(/badge[^>]*>\s*En contabilidad/);
	expect(rowOf('Cliente Antiguo')).toContain('aria-label="En contabilidad"');
	expect(rowOf('Cliente Pendiente')).not.toContain('En contabilidad');
	expect(html).toContain('Saldo $100.000');
});

test('the table reads Nº | Cliente | Fecha del servicio | Total | Saldo | Estado, on the shared table and card', () => {
	const html = listOf({ page: 1 });
	const headings = [...html.matchAll(/<th[^>]*>(?:<a[^>]*>)?([^<]+)/g)].map(([, text]) =>
		text.trim()
	);
	expect(headings).toEqual(['Nº', 'Cliente', 'Fecha del servicio', 'Total', 'Saldo', 'Estado']);
	expect(html).toContain('<table');
	expect(html.split('<table')[0]).toContain('Saldo $480.000');
	expect(html).not.toContain('phone-row');
});
