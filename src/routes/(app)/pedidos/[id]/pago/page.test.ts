import { render } from 'svelte/server';
import { withoutComments } from '$lib/test-html';
import { beforeEach, expect, onTestFinished, test, vi } from 'vitest';
import type { Actor } from '$lib/server/actor';
import { createFixture, MANAGER, SALES } from '$lib/server/db/fixture';
import { cancelOrder } from '$lib/server/services/orders';
import { load } from './+page.server';
import Page from './+page.svelte';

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

async function entryOf(id: number, actor: Actor = SALES): Promise<string> {
	const event = {
		locals: { user: actor },
		params: { id: String(id) },
		platform: { env: { DB: db } }
	};
	const data = await load(event as never);
	return withoutComments(render(Page, { props: { data, form: null } as never }).body);
}

function leadOf(body: string): string | undefined {
	return /<p class="meta payment__lead[^"]*">([^<]*)<\/p>/.exec(body)?.[1];
}

function valorOf(body: string): string | undefined {
	return /<input[^>]*id="amount"[^>]*>/.exec(body)?.[0].match(/value="([^"]*)"/)?.[1] ?? '';
}

// «Fecha» as rendered: empty, date only, and never after today in Bogotá.
function fechaOf(body: string): string {
	return /<input[^>]*id="movement_date"[^>]*>/.exec(body)?.[0] ?? '';
}

test('Valor starts at the order’s Saldo, the lead reads it from the statement', async () => {
	const id = await newOrder();
	await fixture.payment(id, { concept: 'INSTALLMENT', amount: '100.000' });
	const body = await entryOf(id);
	expect(leadOf(body)).toBe(`Pedido #${id} · Saldo $130.000`);
	expect(valorOf(body)).toBe('130.000');
});

test('a billed order explains «Pago» with the statement’s refusal and starts at the deposit pending', async () => {
	const id = await newOrder();
	await fixture.payment(id, { concept: 'SECURITY_DEPOSIT', amount: '50.000' });
	const receivable = await fixture.receivable([id]);
	const body = await entryOf(id);
	expect(leadOf(body)).toBe(`Pedido #${id} · Cuenta de cobro Nº ${receivable}`);
	expect(body).toContain(`El pago va en la cuenta de cobro Nº ${receivable}.`);
	expect(valorOf(body)).toBe('150.000');
});

test('a cancelled order’s lead reads «A favor del cliente», not a Saldo', async () => {
	const id = await newOrder();
	await fixture.payment(id, { concept: 'INSTALLMENT', amount: '100.000' });
	await fixture.payment(id, { concept: 'SECURITY_DEPOSIT', amount: '50.000' });
	await cancelOrder(db, { id, reason: 'Cambió de fecha' }, MANAGER);
	expect(leadOf(await entryOf(id, MANAGER))).toBe(`Pedido #${id} · A favor del cliente $150.000`);
});

test('«Fecha» starts empty, a required date no later than today in Bogotá', async () => {
	vi.useFakeTimers({ toFake: ['Date'] });
	onTestFinished(() => {
		vi.useRealTimers();
	});
	vi.setSystemTime(new Date('2026-11-21T03:00:00Z')); // 10 p.m. on 20 November in Bogotá
	const fecha = fechaOf(await entryOf(await newOrder()));
	expect(fecha).toContain('type="date"');
	expect(fecha).toContain('required');
	expect(fecha).toContain('max="2026-11-20"');
	expect(fecha).not.toMatch(/value="[^"]/);
});
