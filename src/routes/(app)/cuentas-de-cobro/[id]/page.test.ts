import { render } from 'svelte/server';
import { withoutComments } from '$lib/test-html';
import { beforeEach, expect, test, vi } from 'vitest';
import type { Actor } from '$lib/server/actor';
import { ADMIN, createFixture, MANAGER, SALES } from '$lib/server/db/fixture';
import { getTodaysDate } from '$lib/datetime';
import { recordReceivablePayment } from '$lib/server/services/receivables';
import { load } from './+page.server';
import Page from './+page.svelte';

const state = vi.hoisted(() => ({ page: { url: new URL('http://localhost/cuentas-de-cobro/1') } }));
vi.mock('$app/state', () => state);

let fixture: ReturnType<typeof createFixture>;
let orderId: number;

beforeEach(async () => {
	fixture = createFixture();
	const product = await fixture.product({ rental_price: '50000' });
	orderId = await fixture.order({
		order_items: [{ product_id: product, qty: 2, unit_price: 50_000 }],
		transport_cost: 0,
		deposit_amount: 0
	});
});

async function detailOf(id: number, user: Actor = SALES) {
	const event = {
		locals: { user },
		params: { id: String(id) },
		platform: { env: { DB: fixture.db } }
	};
	const data = await load(event as never);
	return { data, body: withoutComments(render(Page, { props: { data } as never }).body) };
}

function menuOf(body: string): string {
	return /<ul class="action-menu__list[^"]*"[\s\S]*?<\/ul>/.exec(body)?.[0] ?? '';
}

test('«Registrar pago» is in the «…» while there is a balance, never a button by «Pagos»', async () => {
	const id = await fixture.receivable([orderId]);
	const { body } = await detailOf(id);
	expect(menuOf(body)).toMatch(
		new RegExp(`<a[^>]*href="/cuentas-de-cobro/${id}/pago"[^>]*>[\\s\\S]*?Registrar pago`)
	);
	expect(body.match(new RegExp(`href="/cuentas-de-cobro/${id}/pago"`, 'g'))).toHaveLength(1);
	const payment = {
		id: String(id),
		payment_method: 'CASH',
		amount: '100.000',
		movement_date: getTodaysDate()
	};
	expect(await recordReceivablePayment(fixture.db, payment, SALES)).toMatchObject({ ok: true });
	expect((await detailOf(id)).body).not.toContain(`/cuentas-de-cobro/${id}/pago`);
});

test('each payment links to its movement in Caja for every Caja reader, with no «Imprimir recibo»', async () => {
	const paymentId = await fixture.payment(orderId, { concept: 'INSTALLMENT', amount: '40.000' });
	const id = await fixture.receivable([orderId]);
	for (const user of [ADMIN, MANAGER, SALES]) {
		const { data, body } = await detailOf(id, user);
		expect(data).toMatchObject({ readsCashBook: true });
		expect(body).toMatch(new RegExp(`<a[^>]*href="/caja/${paymentId}"[^>]*>[\\s\\S]*?Pago`));
		expect(body).not.toContain('Imprimir recibo');
		expect(body).not.toContain('/caja/comprobante');
	}
	const { data } = await detailOf(id);
	const props = { data: { ...data, readsCashBook: false } };
	const plain = withoutComments(render(Page, { props } as never).body);
	expect(plain).not.toContain(`/caja/${paymentId}`);
	expect(plain).toContain('$40.000');
});

test('a paid cuenta greys «Registrar pago» with its reason, still in the «…»', async () => {
	const id = await fixture.receivable([orderId]);
	const payment = {
		id: String(id),
		payment_method: 'CASH',
		amount: '100.000',
		movement_date: getTodaysDate()
	};
	await recordReceivablePayment(fixture.db, payment, SALES);
	const menu = menuOf((await detailOf(id)).body);
	expect(menu).toMatch(
		/<button[^>]*disabled[^>]*>[\s\S]*?Registrar pago[\s\S]*?<small[^>]*>Esta cuenta de cobro ya está pagada\.<\/small>/
	);
});
