import { render } from 'svelte/server';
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
