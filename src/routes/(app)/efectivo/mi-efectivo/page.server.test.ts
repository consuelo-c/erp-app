import { render } from 'svelte/server';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { Actor } from '#lib/server/actor.ts';
import { ADMIN, createFixture, MANAGER } from '#lib/server/db/fixture.ts';
import { useTestEnvironment } from '#lib/server/test-workers.ts';
import { load } from './+page.server';
import Page from './+page.svelte';

const TODAY = '2026-12-07';

let fixture: ReturnType<typeof createFixture>;
let driver: Actor;

beforeEach(async () => {
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime(new Date(`${TODAY}T17:00:00Z`));
	fixture = createFixture();
	useTestEnvironment({ DB: fixture.db });
	driver = await fixture.employee({ roles: ['DRIVER'], full_name: 'Carlos Ospina' });
});

afterEach(() => {
	vi.useRealTimers();
});

async function open(user: Actor) {
	const data = await load({ locals: { user } } as never);
	return render(Page, { props: { data } as never }).body;
}

test("a driver's statement shows with no action button", async () => {
	const line = { product_id: await fixture.product(), qty: 1, unit_price: 5_000_000 };
	const orderId = await fixture.order({ status: 'OUT_FOR_DELIVERY', order_items: [line] });
	await fixture.paymentAs(orderId, driver, {
		concept: 'INSTALLMENT',
		payment_method: 'CASH',
		amount: '680.000',
		movement_date: TODAY
	});
	const body = await open(driver);
	expect(body).toContain('Mi efectivo');
	expect(body).toContain('Mi efectivo');
	expect(body).toContain('$680.000');
	expect(body).not.toContain('Registrar entrega');
	expect(body).not.toContain('<form');
});

test('the manager and admin have no envelope, so no statement', async () => {
	await expect(open(MANAGER)).rejects.toMatchObject({ status: 404 });
	await expect(open(ADMIN)).rejects.toMatchObject({ status: 404 });
});
