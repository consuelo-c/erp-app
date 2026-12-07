import { render } from 'svelte/server';
import { withoutComments } from '$lib/test-html';
import { beforeEach, expect, onTestFinished, test, vi } from 'vitest';
import type { Actor } from '$lib/server/actor';
import { createFixture, DRIVER } from '$lib/server/db/fixture';
import { load } from './+page.server';
import Page from './+page.svelte';

const state = vi.hoisted(() => ({ page: { url: new URL('http://localhost/despachos/1/pago') } }));
vi.mock('$app/state', () => state);

let db: D1Database;
let fixture: ReturnType<typeof createFixture>;
let orderInput: Record<string, unknown>;

beforeEach(async () => {
	fixture = createFixture();
	({ db } = fixture);
	const client = await fixture.contact({ full_name: 'Luz Marina Restrepo' });
	const product = await fixture.product({ name: 'Silla Tiffany dorada', rental_price: '2500' });
	orderInput = {
		client_id: client,
		rental_days: 2,
		order_items: [{ product_id: product, qty: 10, unit_price: 2500 }],
		transport_cost: 180000,
		deposit_amount: 200000
	};
});

function newOrder(overrides: object = {}): Promise<number> {
	return fixture.order({ ...orderInput, ...overrides });
}

async function entryOf(id: number, actor: Actor = DRIVER): Promise<string> {
	const event = {
		locals: { user: actor },
		params: { id: String(id) },
		platform: { env: { DB: db } },
		url: new URL(`http://localhost/despachos/${id}/pago`)
	};
	const data = await load(event as never);
	const { body } = render(Page, { props: { data, form: null } as never });
	return withoutComments(body);
}

function leadOf(body: string): string | undefined {
	return /<p class="meta payment__lead[^"]*">([^<]*)<\/p>/.exec(body)?.[1];
}

function valorOf(body: string): string {
	return /<input[^>]*id="amount"[^>]*>/.exec(body)?.[0].match(/value="([^"]*)"/)?.[1] ?? '';
}

// «Fecha» as rendered: empty, date only, and never after today in Bogotá.
function fechaOf(body: string): string {
	return /<input[^>]*id="movement_date"[^>]*>/.exec(body)?.[0] ?? '';
}

test('on the road, Valor starts at the Saldo and the lead reads the statement’s rows', async () => {
	const id = await newOrder({ status: 'DELIVERED' });
	await fixture.payment(id, { concept: 'INSTALLMENT', amount: '100.000' });
	await fixture.payment(id, { concept: 'SECURITY_DEPOSIT', amount: '50.000' });
	const body = await entryOf(id);
	expect(leadOf(body)).toBe(
		`Pedido #${id} · Luz Marina Restrepo · Saldo $130.000 · Depósito acordado $200.000 · Depósito recibido $50.000`
	);
	expect(valorOf(body)).toBe('130.000');
});

test('at pickup with only the refund, Valor starts at the whole deposit held', async () => {
	const id = await newOrder({ status: 'OUT_FOR_PICKUP' });
	await fixture.payment(id, { concept: 'INSTALLMENT', amount: '230.000' });
	await fixture.payment(id, { concept: 'SECURITY_DEPOSIT', amount: '200.000' });
	const body = await entryOf(id);
	expect(leadOf(body)).toBe(
		`Pedido #${id} · Luz Marina Restrepo · Saldo $0 · Depósito recibido $200.000`
	);
	expect(valorOf(body)).toBe('200.000');
});

test('«Fecha» starts empty, a required date no later than today in Bogotá', async () => {
	vi.useFakeTimers({ toFake: ['Date'] });
	onTestFinished(() => {
		vi.useRealTimers();
	});
	vi.setSystemTime(new Date('2026-11-21T03:00:00Z')); // 10 p.m. on 20 November in Bogotá
	const fecha = fechaOf(await entryOf(await newOrder({ status: 'DELIVERED' })));
	expect(fecha).toContain('type="date"');
	expect(fecha).toContain('required');
	expect(fecha).toContain('max="2026-11-20"');
	expect(fecha).not.toMatch(/value="[^"]/);
});
