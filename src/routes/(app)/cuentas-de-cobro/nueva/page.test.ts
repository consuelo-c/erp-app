import { render } from 'svelte/server';
import { page } from '$app/state';
import { BANNER_FIRST, CHECK_FIELDS, FORM_IS_NOVALIDATE, withoutComments } from '#lib/test-html.ts';
import { beforeEach, expect, test, vi } from 'vitest';
import { createFixture, SALES } from '#lib/server/db/fixture.ts';
import { useTestEnvironment } from '#lib/server/test-workers.ts';
import { cancelOrder } from '#lib/server/services/orders.ts';
import type { ReceivableForm } from '#lib/server/services/receivables.ts';
import { load } from './+page.server';
import Page from './+page.svelte';
import { load as loadEdit } from '../[id]/editar/+page.server';
import EditPage from '../[id]/editar/+page.svelte';

vi.mock('$app/state', () => ({
	page: { params: { id: '1' }, url: new URL('http://localhost/cuentas-de-cobro/1/editar') }
}));

let fixture: ReturnType<typeof createFixture>;

beforeEach(() => {
	fixture = createFixture();
	useTestEnvironment({ DB: fixture.db });
});

async function issueForm(orderId: number) {
	const event = {
		locals: { user: SALES },
		url: new URL(`http://localhost/cuentas-de-cobro/nueva?pedido=${orderId}`)
	};
	const data = (await load(event as never)) as { receivable: ReceivableForm | null };
	return { data, body: withoutComments(render(Page, { props: { data } as never }).body) };
}

test('a client without cédula ni NIT is warned with a link to edit that contact', async () => {
	const orderId = await fixture.order({ client_id: null });
	const { data, body } = await issueForm(orderId);
	const contactId = data.receivable?.client.contactId;
	expect(contactId).toEqual(expect.any(Number));
	expect(body).toMatch(
		new RegExp(
			`<a[^>]*href="/contactos/${contactId}"[^>]*>[\\s\\S]*?Este cliente no tiene cédula ni NIT`
		)
	);
});

test('a client with a documento gets no warning', async () => {
	const orderId = await fixture.order();
	const { data, body } = await issueForm(orderId);
	expect(data.receivable?.client.contactId).toEqual(expect.any(Number));
	expect(body).not.toContain('Este cliente no tiene cédula ni NIT');
});

test('the edit form carries the client contact id', async () => {
	const contactId = await fixture.contact();
	const orderId = await fixture.order({ client_id: contactId });
	const id = await fixture.receivable([orderId]);
	const event = {
		locals: { user: SALES },
		params: { id: String(id) }
	};
	const data = (await loadEdit(event as never)) as { receivable: ReceivableForm };
	expect(data.receivable.client.contactId).toBe(contactId);
});

test('the form saves from the shared action row', async () => {
	const orderId = await fixture.order();
	const { body } = await issueForm(orderId);
	expect(body).toMatch(
		/<div class="screen__action"><a[^>]*>Cancelar<\/a> <button type="submit" class="btn[^"]*">/
	);
});

test('a refusal shows the banner first and outlines the wrong control and group', async () => {
	const orderId = await fixture.order();
	const { data } = await issueForm(orderId);
	const form = {
		message: CHECK_FIELDS,
		errors: { payment_terms: 'Escribe la forma de pago', orders: 'Marca al menos un pedido' }
	};
	const body = withoutComments(render(Page, { props: { data, form } as never }).body);
	expect(body).toMatch(FORM_IS_NOVALIDATE);
	expect(body).toMatch(BANNER_FIRST);
	expect(body).toMatch(/<input[^>]*id="payment_terms"[^>]*aria-invalid="true"/);
	expect(body).toContain('Escribe la forma de pago</p>');
	expect(body).toMatch(/<fieldset[^>]*class="choice[^"]*choice--invalid/);
});

async function editBody(id: number): Promise<string> {
	const event = {
		locals: { user: SALES },
		params: { id: String(id) }
	};
	const data = await loadEdit(event as never);
	const body = withoutComments(render(EditPage, { props: { data, form: null } as never }).body);
	return body.replace(/\s+/g, ' ');
}

test("«Editar» of a cuenta with one order says where the client is changed, linking to that order's edit form", async () => {
	const orderId = await fixture.order();
	const id = await fixture.receivable([orderId]);
	const body = await editBody(id);
	expect(body).toMatch(
		new RegExp(
			`Para cambiar el cliente, edite el <a[^>]*href="/pedidos/${orderId}/editar"[^>]*>pedido #${orderId}</a>`
		)
	);
	expect(body).not.toContain('deje un solo pedido');
});

test('«Editar» of a cuenta with several orders shows the steps', async () => {
	const clientId = await fixture.contact();
	const first = await fixture.order({ client_id: clientId });
	const second = await fixture.order({ client_id: clientId });
	const id = await fixture.receivable([first, second]);
	const body = await editBody(id);
	expect(body).toContain(
		'Para cambiar el cliente: deje un solo pedido en esta cuenta, cambie el cliente de ese pedido (la cuenta lo sigue), corrija los demás pedidos y vuelva a agregarlos.'
	);
	expect(body).not.toContain('Para cambiar el cliente, edite');
});

test('a cancelled order still counts: one active and one cancelled make several', async () => {
	const clientId = await fixture.contact();
	const first = await fixture.order({ client_id: clientId });
	const second = await fixture.order({ client_id: clientId });
	const id = await fixture.receivable([first, second]);
	expect(
		await cancelOrder(fixture.db, { id: second, reason: 'El cliente canceló' }, SALES)
	).toMatchObject({ ok: true });
	const body = await editBody(id);
	expect(body).toContain('deje un solo pedido');
	expect(body).not.toContain('Para cambiar el cliente, edite');
});

test('issuing a new cuenta shows neither text', async () => {
	const orderId = await fixture.order();
	const { body } = await issueForm(orderId);
	expect(body).not.toContain('Para cambiar el cliente');
});

async function orderOf(total: number, fields: Record<string, unknown> = {}) {
	const line = { product_id: await fixture.product(), qty: 1, unit_price: total };
	return fixture.order({ order_items: [line], ...fields });
}

async function picker(search = '') {
	Object.assign(page, { url: new URL(`http://localhost/cuentas-de-cobro/nueva${search}`) });
	const event = {
		locals: { user: SALES },
		url: new URL(`http://localhost/cuentas-de-cobro/nueva${search}`)
	};
	const data = await load(event as never);
	return withoutComments(render(Page, { props: { data } as never }).body);
}

test('bare /nueva asks which pedido, with the meta line and no error banner', async () => {
	await fixture.order();
	const body = (await picker()).replace(/\s+/g, ' ');
	expect(body).toContain('¿De qué pedido es la cuenta de cobro?');
	expect(body).toContain(
		'Pedidos sin cancelar y sin otra cuenta de cobro. Después puedes sumar otros pedidos del mismo cliente.'
	);
	expect(body).toContain('placeholder="Número de pedido o cliente"');
	expect(body).not.toContain('notice');
	expect(body).not.toContain('La cuenta de cobro se emite desde un pedido');
	expect(body).toMatch(
		/aria-label="Cerrar"[^>]*href="\/cuentas-de-cobro"|href="\/cuentas-de-cobro"[^>]*aria-label="Cerrar"/
	);
});

test('the picker searches through the shared search form: text only, «Buscar» last', async () => {
	const body = await picker('?texto=ana');
	expect(body).toContain('class="search-form svelte-');
	expect(body).toContain('Filtros');
	expect(body).toMatch(/name="texto"[^>]*value="ana"|value="ana"[^>]*name="texto"/);
	expect(body).not.toContain('name="desde"');
	expect(body).toMatch(/search-form__submit[^>]*>\s*Buscar\s*<\/button>/);
});

test('a row names the pedido and client, its event, total and Saldo, and opens the form', async () => {
	const orderId = await orderOf(1976640, { event_date: '2026-12-26' });
	const body = await picker();
	expect(body).toMatch(new RegExp(`href="/cuentas-de-cobro/nueva\\?pedido=${orderId}"`));
	expect(body).toContain(`Pedido #${orderId} · `);
	expect(body).toContain('Evento Sáb 26 dic · Total $1.976.640');
	expect(body).toContain('Saldo');
	expect(body).toContain('$1.976.640');
});

test('a paid-up pedido shows «Pagado» instead of its Saldo and is still offered', async () => {
	const orderId = await orderOf(500000);
	await fixture.payment(orderId, { amount: '500.000' });
	const body = await picker();
	expect(body).toContain('Pagado');
	expect(body).toContain(`pedido=${orderId}`);
});

test('?texto= narrows the picker, and more than 50 matches say so', async () => {
	await fixture.order();
	expect(await picker('?texto=zzzz')).toContain('Ningún pedido coincide');
	for (let count = 0; count < 50; count++) {
		await fixture.order();
	}
	expect(await picker()).toContain('Se muestran los 50 pedidos más recientes');
});

test('the form opens «Desde el pedido» linking back to the picker', async () => {
	const orderId = await fixture.order();
	const body = (await issueForm(orderId)).body.replace(/\s+/g, ' ');
	expect(body).toMatch(
		new RegExp(
			`Desde el pedido #${orderId} · <a class="tap-link" href="/cuentas-de-cobro/nueva">Elegir otro pedido</a>`
		)
	);
});

test('each pedido row shows Total, Pagado and Saldo, the origin first and locked, paid ones badged', async () => {
	const clientId = await fixture.contact();
	const earlier = await orderOf(300000, { client_id: clientId, event_date: '2026-11-01' });
	const origin = await orderOf(1000000, { client_id: clientId, event_date: '2026-12-26' });
	await fixture.payment(origin, { amount: '400.000' });
	await fixture.payment(earlier, { amount: '300.000' });
	const body = (await issueForm(origin)).body.replace(/\s+/g, ' ');
	expect(body.indexOf(`Pedido #${origin}`)).toBeLessThan(body.indexOf(`Pedido #${earlier}`));
	expect(body).toContain('pedido de origen');
	expect(body).toContain('✓');
	expect(body).toContain('Total</span>$1.000.000');
	expect(body).toContain('Pagado</span>$400.000');
	expect(body).toMatch(/Saldo<\/span><b>\$600\.000<\/b>/);
	expect(body).toMatch(/Pagado<\/span>\$300\.000/);
	expect(body).toMatch(/badge--success[^>]*>(?:<[^>]*>[^<]*<\/span>)? Pagado</);
	expect(body).toContain('Fecha del servicio 26 dic 2026 (el último evento)');
	expect(body).toContain('En contabilidad desde el');
	expect(body).toMatch(/<input type="hidden" name="orders" value="/);
});

test('the edit form shows the same figures per pedido', async () => {
	const orderId = await orderOf(200000);
	await fixture.payment(orderId, { amount: '50.000' });
	const id = await fixture.receivable([orderId]);
	const body = await editBody(id);
	expect(body).toContain('Total</span>$200.000');
	expect(body).toContain('Pagado</span>$50.000');
	expect(body).toMatch(/Saldo<\/span><b>\$150\.000<\/b>/);
	expect(body).not.toContain('pedido de origen');
});

test('«Limpiar filtros» shows only with a text, and links to the bare picker', async () => {
	expect(await picker()).not.toContain('Limpiar filtros');
	expect(await picker('?texto=ana')).toMatch(
		/<a [^>]*href="\/cuentas-de-cobro\/nueva"[^>]*>Limpiar filtros<\/a>/
	);
});
