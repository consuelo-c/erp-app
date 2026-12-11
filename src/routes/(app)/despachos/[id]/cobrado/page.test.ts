import { isHttpError, isRedirect } from '@sveltejs/kit';
import type { DatabaseSync } from 'node:sqlite';
import { render } from 'svelte/server';
import { withoutComments } from '$lib/test-html';
import { beforeEach, expect, test, vi } from 'vitest';
import type { Actor } from '$lib/server/actor';
import { createFixture, DRIVER, WAREHOUSE } from '$lib/server/db/fixture';
import type { OrderStatus } from '$lib/server/services/orders';
import { actions, load } from './+page.server';
import Page from './+page.svelte';

const state = vi.hoisted(() => ({
	page: { url: new URL('http://localhost/despachos/1/cobrado') },
	online: { current: true }
}));
vi.mock('$app/state', () => ({ page: state.page }));
vi.mock('svelte/reactivity/window', () => ({ online: state.online }));

let db: D1Database;
let database: DatabaseSync;
let fixture: ReturnType<typeof createFixture>;

beforeEach(async () => {
	state.online.current = true;
	fixture = createFixture();
	({ db, database } = fixture);
});

async function newOrder(status: OrderStatus): Promise<number> {
	const client = await fixture.contact({ full_name: 'Laura Restrepo' });
	const product = await fixture.product({ name: 'Silla Tiffany dorada', rental_price: '2500' });
	return fixture.order({
		client_id: client,
		status,
		rental_days: 2,
		order_items: [{ product_id: product, qty: 10, unit_price: 2500 }],
		transport_cost: 180000,
		deposit_amount: 200000
	});
}

function eventOf(id: number, user: Actor = DRIVER, body: Record<string, string> = {}) {
	const request = new Request('http://localhost/', {
		method: 'POST',
		body: new URLSearchParams(body)
	});
	return {
		locals: { user },
		params: { id: String(id) },
		platform: { env: { DB: db } },
		request,
		url: new URL('http://localhost/despachos/' + id + '/cobrado')
	};
}

async function thrownBy(run: () => unknown): Promise<unknown> {
	try {
		await run();
	} catch (error) {
		return error;
	}
	return null;
}

async function formOf(id: number, user: Actor = DRIVER): Promise<string> {
	const data = await load(eventOf(id, user) as never);
	return withoutComments(render(Page, { props: { data, form: null } as never }).body);
}

function inputOf(body: string, name: string): string {
	return new RegExp(`<input[^>]*name="${name}"[^>]*>`).exec(body)?.[0] ?? '';
}

test('the amount opens on the Por cobrar and the hint shows how it splits', async () => {
	const body = await formOf(await newOrder('DELIVERED'));
	expect(inputOf(body, 'amount')).toContain('value="430.000"');
	expect(body).toContain('Pedido #');
	expect(body).toContain('Se registra: Abono $230.000 + Depósito $200.000');
	expect(body).toMatch(/name="payment_method"[^>]*value="CASH"[^>]*checked/);
	expect(body).not.toContain('value="OTHER"');
	expect(body).toContain('Nota (opcional)');
});

test('an offline form disables its submit', async () => {
	state.online.current = false;
	const body = await formOf(await newOrder('DELIVERED'));
	expect(body).toMatch(
		/<button[^>]*disabled[^>]*type="submit"|<button[^>]*type="submit"[^>]*disabled/
	);
});

test('saving writes the Abono and the Depósito and goes back to the order', async () => {
	const id = await newOrder('DELIVERED');
	const body = { amount: '$430.000', payment_method: 'TRANSFER', notes: 'Pagó al recibir' };
	const thrown = await thrownBy(() => actions.default(eventOf(id, DRIVER, body) as never));
	expect(isRedirect(thrown)).toBe(true);
	expect((thrown as { location: string }).location).toContain(`/despachos/${id}`);
	const rows = database
		.prepare(
			'select concept, amount, payment_method from cash_movements where entity_id = ? order by id'
		)
		.all(id);
	expect(rows).toEqual([
		{ concept: 'INSTALLMENT', amount: 230000, payment_method: 'TRANSFER' },
		{ concept: 'SECURITY_DEPOSIT', amount: 200000, payment_method: 'TRANSFER' }
	]);
});

test('an amount above the Por cobrar comes back as the amount error, nothing written', async () => {
	const id = await newOrder('DELIVERED');
	const body = { amount: '$430.001', payment_method: 'CASH' };
	const result = await actions.default(eventOf(id, DRIVER, body) as never);
	expect(result).toMatchObject({
		status: 400,
		data: { errors: { amount: 'Supera lo que hay por cobrar ($430.000).' } }
	});
	expect(database.prepare('select count(*) as count from cash_movements').get()).toEqual({
		count: 0
	});
});

test('outside the window or a role that never records, the form is not offered', async () => {
	const early = await newOrder('CONFIRMED');
	expect(isRedirect(await thrownBy(() => load(eventOf(early) as never)))).toBe(true);
	const road = await newOrder('DELIVERED');
	const thrown = await thrownBy(() => load(eventOf(road, WAREHOUSE) as never));
	expect(isHttpError(thrown) && 403 === thrown.status).toBe(true);
});
