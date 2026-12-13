import { render } from 'svelte/server';
import { BANNER_FIRST, CHECK_FIELDS, FORM_IS_NOVALIDATE, withoutComments } from '$lib/test-html';
import { beforeEach, expect, test } from 'vitest';
import { createFixture, SALES } from '$lib/server/db/fixture';
import type { ReceivableForm } from '$lib/server/services/receivables';
import { load } from './+page.server';
import Page from './+page.svelte';
import { load as loadEdit } from '../[id]/editar/+page.server';

let fixture: ReturnType<typeof createFixture>;

beforeEach(() => {
	fixture = createFixture();
});

async function issueForm(orderId: number) {
	const event = {
		locals: { user: SALES },
		url: new URL(`http://localhost/cuentas-de-cobro/nueva?pedido=${orderId}`),
		platform: { env: { DB: fixture.db } }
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
		params: { id: String(id) },
		platform: { env: { DB: fixture.db } }
	};
	const data = (await loadEdit(event as never)) as { receivable: ReceivableForm };
	expect(data.receivable.client.contactId).toBe(contactId);
});

test('the form saves from the shared action row', async () => {
	const orderId = await fixture.order();
	const { body } = await issueForm(orderId);
	expect(body).toMatch(/<div class="screen__action"><button type="submit" class="btn[^"]*">/);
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
