import { isHttpError } from '@sveltejs/kit';
import { render } from 'svelte/server';
import { beforeEach, expect, test, vi } from 'vitest';
import { ADMIN, createFixture, DRIVER, MANAGER, SALES, WAREHOUSE } from '#lib/server/db/fixture.ts';
import { useTestEnvironment } from '#lib/server/test-workers.ts';
import { BANNER_FIRST, FORM_IS_NOVALIDATE, withoutComments } from '#lib/test-html.ts';
import { actions, load } from './+page.server';
import Page from './+page.svelte';

vi.mock('$app/state', () => ({
	page: { url: new URL('http://localhost/configuracion/numeracion') }
}));

let fixture: ReturnType<typeof createFixture>;

beforeEach(() => {
	fixture = createFixture();
	useTestEnvironment({ DB: fixture.db });
});

function event(user: unknown, fields: Record<string, string> = {}) {
	const body = new FormData();
	for (const [name, value] of Object.entries(fields)) {
		body.set(name, value);
	}
	const request = new Request('http://localhost/configuracion/numeracion', {
		method: 'POST',
		body
	});
	return { locals: { user }, request } as never;
}

async function bodyWith(form: unknown): Promise<string> {
	const data = await load(event(ADMIN));
	return withoutComments(render(Page, { props: { data, form } as never }).body);
}

test('every role but ADMIN is refused on the page and on its action', async () => {
	for (const user of [MANAGER, SALES, WAREHOUSE, DRIVER]) {
		const opened = await Promise.resolve(load(event(user))).catch((caught) => caught);
		const saved = await Promise.resolve(actions.default(event(user, { QUOTES: '50' }))).catch(
			(caught) => caught
		);
		expect(isHttpError(opened, 403)).toBe(true);
		expect(isHttpError(saved, 403)).toBe(true);
	}
});

test('the page shows the last and the next number of the five series', async () => {
	await fixture.quote();
	await actions.default(event(ADMIN, { QUOTES: '4885' }));
	const body = await bodyWith(null);
	for (const label of [
		'Pedidos',
		'Cotizaciones',
		'Cuentas de cobro',
		'Recibos de caja',
		'Comprobantes de egreso'
	]) {
		expect(body).toContain(`>${label}</label>`);
	}
	expect(body).toContain('Último usado: 1<');
	expect(body).toMatch(/<input[^>]*id="QUOTES"[^>]*value="4885"/);
	expect(body.match(/Todavía no se ha usado ninguno/g)).toHaveLength(4);
});

test('a number already used fails on its field', async () => {
	await fixture.quote();
	const refused = await actions.default(event(ADMIN, { QUOTES: '1' }));
	expect(refused).toMatchObject({ status: 400 });
	const body = await bodyWith((refused as { data: unknown }).data);
	expect(body).toMatch(FORM_IS_NOVALIDATE);
	expect(body).toMatch(BANNER_FIRST);
	expect(body).toMatch(/<input[^>]*id="QUOTES"[^>]*aria-invalid="true"/);
	expect(body).toContain('Escribe un número entero mayor que 1, el último usado</p>');
});

test('saving says so', async () => {
	const saved = await actions.default(event(ADMIN, { ORDERS: '50' }));
	expect(saved).toEqual({ saved: true });
	expect(await bodyWith(saved)).toContain('Numeración guardada con éxito');
});
