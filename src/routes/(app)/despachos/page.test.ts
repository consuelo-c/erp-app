import { render } from 'svelte/server';
import { beforeEach, expect, test } from 'vitest';
import { DRIVER, createFixture } from '#lib/server/db/fixture.ts';
import { getDispatchDay } from '#lib/server/services/dispatch.ts';
import Page from './+page.svelte';

const address = { address_1: 'Calle 10 # 43-12, El Poblado', address_2: null };

let fixture: ReturnType<typeof createFixture>;

beforeEach(async () => {
	fixture = createFixture();
});

async function cards(deposit: number, paid: boolean): Promise<string> {
	const client = await fixture.contact({ full_name: 'Luz Marina Restrepo' });
	const product = await fixture.product({ name: 'Silla Tiffany dorada', rental_price: '2500' });
	const id = await fixture.order({
		client_id: client,
		event_date: '2026-08-15',
		delivery_date: '2026-08-14',
		pickup_date: '2026-08-14',
		rental_days: 1,
		delivery_attributes: { method: 'COMPANY_DELIVERY', time: '14:00', ...address },
		pickup_attributes: { method: 'COMPANY_PICKUP', time: '08:00', ...address },
		order_items: [{ product_id: product, qty: 10, unit_price: 2500 }],
		transport_cost: 0,
		deposit_amount: deposit,
		status: 'DELIVERED'
	});
	if (paid) {
		await fixture.payment(id, { concept: 'INSTALLMENT', amount: '25.000' });
		await fixture.payment(id, { concept: 'SECURITY_DEPOSIT', amount: '200.000' });
	}
	const day = await getDispatchDay(fixture.db, '2026-08-14', DRIVER);
	return render(Page, {
		props: { params: {}, data: { roles: ['DRIVER'], username: null, day, capturedAt: null } }
	}).body;
}

test('a pickup card reads Cobrar', async () => {
	const body = await cards(200000, false);
	expect(body).toContain('Cobrar <b>$225.000</b>');
	expect(body).not.toContain('Devolver depósito');
});

test('a paid pickup card reads Devolver depósito and no Cobrar', async () => {
	const body = await cards(200000, true);
	expect(body).toContain('Devolver depósito <b>$200.000</b>');
	expect(body).not.toContain('Cobrar');
});
