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
	page: { url: new URL('http://localhost/despachos/1/devolucion') },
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
		url: new URL('http://localhost/despachos/' + id + '/devolucion')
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

async function atPickup(): Promise<number> {
	const id = await newOrder('OUT_FOR_PICKUP');
	await fixture.payment(id, { concept: 'SECURITY_DEPOSIT', amount: '200.000' });
	return id;
}

test('the amount opens on the deposit to return, one method, no split hint', async () => {
	const body = await formOf(await atPickup());
	expect(inputOf(body, 'amount')).toContain('value="200.000"');
	expect(body).not.toContain('Se registra');
	expect(body).toMatch(/name="payment_method"[^>]*value="CASH"[^>]*checked/);
});

test('an offline form disables its submit', async () => {
	state.online.current = false;
	const body = await formOf(await atPickup());
	expect(body).toMatch(
		/<button[^>]*disabled[^>]*type="submit"|<button[^>]*type="submit"[^>]*disabled/
	);
});

test('saving writes one deposit refund and goes back to the order', async () => {
	const id = await atPickup();
	const body = { amount: '$150.000', payment_method: 'CASH' };
	const thrown = await thrownBy(() => actions.default(eventOf(id, DRIVER, body) as never));
	expect(isRedirect(thrown)).toBe(true);
	expect((thrown as { location: string }).location).toContain(`/despachos/${id}`);
	const rows = database
		.prepare(
			"select concept, amount from cash_movements where entity_id = ? and concept = 'DEPOSIT_REFUND'"
		)
		.all(id);
	expect(rows).toEqual([{ concept: 'DEPOSIT_REFUND', amount: -150000 }]);
});

test('more than the deposit comes back as the amount error', async () => {
	const id = await atPickup();
	const result = await actions.default(
		eventOf(id, DRIVER, { amount: '$200.001', payment_method: 'CASH' }) as never
	);
	expect(result).toMatchObject({
		status: 400,
		data: { errors: { amount: 'Devuelve más del depósito recibido ($200.000).' } }
	});
});

test('before pickup, with no deposit, or for a role that never records, the form is not offered', async () => {
	const delivered = await newOrder('DELIVERED');
	const noDeposit = await newOrder('OUT_FOR_PICKUP');
	const deposited = await atPickup();
	expect(isRedirect(await thrownBy(() => load(eventOf(delivered) as never)))).toBe(true);
	expect(isRedirect(await thrownBy(() => load(eventOf(noDeposit) as never)))).toBe(true);
	const thrown = await thrownBy(() => load(eventOf(deposited, WAREHOUSE) as never));
	expect(isHttpError(thrown) && 403 === thrown.status).toBe(true);
});
