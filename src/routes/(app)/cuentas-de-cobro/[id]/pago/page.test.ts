import { render } from 'svelte/server';
import { withoutComments } from '$lib/test-html';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createFixture, SALES } from '$lib/server/db/fixture';
import { load } from './+page.server';
import Page from './+page.svelte';

let fixture: ReturnType<typeof createFixture>;

beforeEach(() => {
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime(new Date('2026-11-21T03:00:00Z')); // 10 p.m. on 20 November in Bogotá
	fixture = createFixture();
});

afterEach(() => {
	vi.useRealTimers();
});

test('«Fecha» starts empty, a required date no later than today in Bogotá', async () => {
	const product = await fixture.product({ rental_price: '50000' });
	const order = await fixture.order({
		order_items: [{ product_id: product, qty: 2, unit_price: 50_000 }]
	});
	const id = await fixture.receivable([order]);
	const event = {
		locals: { user: SALES },
		params: { id: String(id) },
		platform: { env: { DB: fixture.db } }
	};
	const data = await load(event as never);
	const body = withoutComments(render(Page, { props: { data, form: null } as never }).body);
	const fecha = /<input[^>]*id="movement_date"[^>]*>/.exec(body)?.[0] ?? '';
	expect(fecha).toContain('type="date"');
	expect(fecha).toContain('required');
	expect(fecha).toContain('max="2026-11-20"');
	expect(fecha).not.toMatch(/value="[^"]/);
});
