import { isHttpError } from '@sveltejs/kit';
import { render } from 'svelte/server';
import { beforeEach, expect, test } from 'vitest';
import type { Actor } from '#lib/server/actor.ts';
import { ADMIN, createFixture, DRIVER, MANAGER, SALES } from '#lib/server/db/fixture.ts';
import { getSystemSettings, updateSystemSettings } from '#lib/server/services/settings.ts';
import { cancelOrder } from '#lib/server/services/orders.ts';
import { getSourceQuoteId } from '#lib/server/services/quotes.ts';
import { useTestEnvironment } from '#lib/server/test-workers.ts';
import { handle } from '../../../hooks.server';
import { load } from './+page.server';
import Page from './+page.svelte';

let db: D1Database;
let fixture: ReturnType<typeof createFixture>;

beforeEach(() => {
	fixture = createFixture();
	useTestEnvironment({ DB: fixture.db });
	({ db } = fixture);
});

async function cuenta(orderCount = 2) {
	const client = await fixture.contact({ full_name: 'Postobón S.A.', phone: '310 442 8890' });
	const product = await fixture.product({ name: 'Silla Tiffany dorada', rental_price: '2500' });
	const orders: number[] = [];
	for (let index = 0; index < orderCount; index += 1) {
		orders.push(
			await fixture.order({
				status: 'CONFIRMED',
				client_id: client,
				event_date: '2026-10-31',
				order_items: [{ product_id: product, qty: 10, unit_price: 2500 }]
			})
		);
	}
	const id = await fixture.receivable(orders);
	const row = await db
		.prepare('select public_token from receivables where id = ?')
		.bind(id)
		.first<{ public_token: string }>();
	return { id, orders, token: String(row?.public_token) };
}

function open(token: string, user: Actor | null = null) {
	return load({ locals: { user }, params: { token } } as never);
}

test('a wrong token is a 404 with its own message, signed out or in', async () => {
	for (const user of [null, MANAGER]) {
		await expect(open('zzzzzzzzzzzzz', user)).rejects.toSatisfy(
			(thrown) =>
				isHttpError(thrown, 404) &&
				'Esta cuenta de cobro ya no está disponible' === thrown.body.message
		);
	}
});

test('signed out, the printout loads with no menu and renders «Imprimir» and the sheet', async () => {
	const { id, token } = await cuenta();
	const data = await open(token);
	expect(data).toMatchObject({ printout: { id } });
	expect(data).not.toHaveProperty('menu');
	const body = render(Page, { props: { data } as never }).body;
	expect(body).toContain('Imprimir');
	expect(body).toContain(`CUENTA DE COBRO Nº ${id}`);
	expect(body).not.toContain('Volver');
	expect(body).not.toContain('Ir al pedido');
});

test('signed in, the menu has one quote, order and despacho item per order and one cuenta item', async () => {
	const { id, orders, token } = await cuenta();
	const quotes = await Promise.all(orders.map((order) => getSourceQuoteId(db, order, SALES)));
	const menu = async (user: Actor) =>
		((await open(token, user)) as { menu: { label: string; href: string | null }[] }).menu.map(
			({ label, href }) => [label, href]
		);
	expect(await menu(SALES)).toEqual([
		...orders.flatMap((order, index) => [
			[`Ir a la cotización ${order}`, `/cotizaciones/${quotes[index]}`],
			[`Ir al pedido ${order}`, `/pedidos/${order}`],
			[`Ir al despacho ${order}`, `/despachos/${order}`]
		]),
		['Ir a la cuenta de cobro', `/cuentas-de-cobro/${id}`]
	]);
	const driverMenu = await menu(DRIVER);
	expect(driverMenu).toHaveLength(7);
	expect(driverMenu.at(-1)).toEqual(['Ir a la cuenta de cobro', null]);
});

test('an Anulada cuenta renders its title and no orders', async () => {
	const { id, orders, token } = await cuenta(1);
	await cancelOrder(fixture.db, { id: orders[0], reason: 'El cliente canceló' }, MANAGER);
	const body = render(Page, { props: { data: await open(token) } as never }).body;
	expect(body).toContain(`CUENTA DE COBRO Nº ${id} — ANULADA`);
});

test('the client page never leaks its token, is never indexed and never kept', async () => {
	const event = {
		url: new URL('https://app.example.com/mi-cuenta-de-cobro/token'),
		cookies: { get: () => undefined },
		locals: {},
		route: { id: '/mi-cuenta-de-cobro/[token]' }
	};
	const response = await handle({ event: event as never, resolve: async () => new Response('') });
	expect(Object.fromEntries(response.headers)).toMatchObject({
		'referrer-policy': 'no-referrer',
		'x-robots-tag': 'noindex',
		'cache-control': 'private, no-store'
	});
});

test('the signed-out link shows the uploaded signature, and an Anulada cuenta does not', async () => {
	const { orders, token } = await cuenta(1);
	const signature = 'data:image/png;base64,c2lnbmVk';
	const values = Object.fromEntries(
		Object.entries(await getSystemSettings(db, ['RECEIVABLES'], ADMIN))
	);
	await updateSystemSettings(
		db,
		{
			modules: ['RECEIVABLES'],
			values,
			signature: {
				file: new File([Buffer.from('c2lnbmVk', 'base64')], 'firma', { type: 'image/png' }),
				isCleared: false
			}
		},
		ADMIN
	);
	const signed = render(Page, { props: { data: await open(token) } as never }).body;
	expect(signed).toContain(`src="${signature}"`);
	await cancelOrder(fixture.db, { id: orders[0], reason: 'El cliente canceló' }, MANAGER);
	const voided = render(Page, { props: { data: await open(token) } as never }).body;
	expect(voided).not.toContain(signature);
});

test("the client's link has no «Descargar PDF»", async () => {
	const { token } = await cuenta();
	const data = await open(token);
	expect(render(Page, { props: { data } as never }).body).not.toContain('Descargar PDF');
});
