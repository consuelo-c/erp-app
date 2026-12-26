import { render } from 'svelte/server';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { DRIVER, createFixture } from '#lib/server/db/fixture.ts';
import { getDispatchDay } from '#lib/server/services/dispatch.ts';
import Page from './+page.svelte';

const address = { address_1: 'Calle 10 # 43-12, El Poblado', address_2: null };

let fixture: ReturnType<typeof createFixture>;

beforeEach(async () => {
	fixture = createFixture();
});

afterEach(() => {
	vi.useRealTimers();
});

async function cards(deposit: number, paid: boolean, installmentOnly = false): Promise<string> {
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
	if (paid || installmentOnly) {
		await fixture.payment(id, { concept: 'INSTALLMENT', amount: '25.000' });
	}
	if (paid) {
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

test('a card with saldo and deposit pending says what Cobrar is made of', async () => {
	const body = await cards(200000, false);
	expect(body).toContain('Cobrar <b>$225.000</b> · saldo $25.000 + depósito $200.000');
});

test('a card with only the deposit pending reads «· depósito»', async () => {
	const body = await cards(200000, false, true);
	expect(body).toContain('Cobrar <b>$200.000</b> · depósito');
	expect(body).not.toContain('saldo');
});

test('a card with no deposit pending has no detail', async () => {
	const body = await cards(0, false);
	expect(body).toMatch(/Cobrar <b>\$25\.000<\/b><\/p>/);
});

test('a row carries the client’s phone, WhatsApp and deposit pending', async () => {
	const client = await fixture.contact({
		full_name: 'Luz Marina Restrepo',
		phone: '573104428890',
		whatsapp: 'LuzMarinaR'
	});
	await fixture.order({
		client_id: client,
		event_date: '2026-08-15',
		delivery_date: '2026-08-14',
		pickup_date: '2026-08-16',
		rental_days: 1,
		delivery_attributes: { method: 'COMPANY_DELIVERY', time: '14:00', ...address },
		transport_cost: 0,
		deposit_amount: 200000
	});
	const day = await getDispatchDay(fixture.db, '2026-08-14', DRIVER);
	expect(day.rows[0]).toMatchObject({
		clientPhone: '573104428890',
		clientWhatsapp: 'LuzMarinaR',
		depositPending: 200000
	});
});

async function tripCard(
	contact: { phone?: string; whatsapp?: string },
	viewDate = '2026-08-14'
): Promise<string> {
	const client = await fixture.contact({ full_name: 'Luz Marina Restrepo', ...contact });
	await fixture.order({
		client_id: client,
		event_date: '2026-08-15',
		delivery_date: '2026-08-14',
		pickup_date: '2026-08-16',
		rental_days: 1,
		delivery_attributes: { method: 'COMPANY_DELIVERY', time: '14:00', ...address },
		transport_cost: 0,
		deposit_amount: 0
	});
	const day = await getDispatchDay(fixture.db, viewDate, DRIVER);
	if (!contact.phone) {
		day.rows = day.rows.map((row) => ({ ...row, clientPhone: null }));
	}
	return render(Page, {
		props: { params: {}, data: { roles: ['DRIVER'], username: null, day, capturedAt: null } }
	}).body;
}

function hrefs(body: string): string[] {
	return [...body.matchAll(/<a [^>]*aria-label="(Llamar|WhatsApp)[^"]*"[^>]*>/g)].map(
		([tag]) => tag.match(/href="([^"]+)"/)?.[1] ?? ''
	);
}

test('a card shows Llamar and WhatsApp links for the client’s phone', async () => {
	const body = await tripCard({ phone: '573104428890' });
	expect(hrefs(body)).toEqual(['tel:+573104428890', 'https://wa.me/573104428890']);
});

test('the WhatsApp button prefers the client’s username', async () => {
	const body = await tripCard({ phone: '573104428890', whatsapp: 'LuzMarinaR' });
	expect(hrefs(body)).toEqual(['tel:+573104428890', 'https://wa.me/LuzMarinaR']);
});

test('a card without a phone or WhatsApp has no buttons', async () => {
	const body = await tripCard({});
	expect(hrefs(body)).toEqual([]);
});

test('a card with only a WhatsApp username has no Llamar', async () => {
	const body = await tripCard({ whatsapp: 'LuzMarinaR' });
	expect(hrefs(body)).toEqual(['https://wa.me/LuzMarinaR']);
});

test('a late trip has an Atrasado badge and its time line has no prefix', async () => {
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime(new Date('2026-08-15T17:00:00Z'));
	const body = await tripCard({}, '2026-08-15');
	expect(body).toMatch(/badge--error[^>]*><!---->Atrasado|badge--error[^>]*>Atrasado/);
	expect(body).not.toContain('Atrasado ·');
});

test('a trip on its day has no Atrasado badge', async () => {
	const body = await tripCard({});
	expect(body).not.toContain('Atrasado');
});
