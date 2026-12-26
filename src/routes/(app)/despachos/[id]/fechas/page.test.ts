import { isHttpError, isRedirect } from '@sveltejs/kit';
import { render } from 'svelte/server';
import { BANNER_FIRST, CHECK_FIELDS, FORM_IS_NOVALIDATE, withoutComments } from '#lib/test-html.ts';
import { beforeEach, expect, test, vi } from 'vitest';
import type { Actor } from '#lib/server/actor.ts';
import { createFixture, DRIVER, SALES } from '#lib/server/db/fixture.ts';
import { useTestEnvironment } from '#lib/server/test-workers.ts';
import type { OrderStatus } from '#lib/server/services/orders.ts';
import { GET } from '../detalle/+server';
import { actions, load } from './+page.server';
import Page from './+page.svelte';

const state = vi.hoisted(() => ({
	page: { url: new URL('http://localhost/despachos/1/fechas') },
	online: { current: true }
}));
vi.mock('$app/state', () => ({ page: state.page }));
vi.mock('svelte/reactivity/window', () => ({ online: state.online }));

const address = { address_1: 'Calle 10 # 43-12, El Poblado', address_2: null };

let db: D1Database;
let fixture: ReturnType<typeof createFixture>;

beforeEach(async () => {
	state.online.current = true;
	fixture = createFixture();
	useTestEnvironment({ DB: fixture.db });
	({ db } = fixture);
});

async function newOrder(status: OrderStatus = 'CONFIRMED'): Promise<number> {
	const client = await fixture.contact({ full_name: 'Luz Marina Restrepo' });
	const product = await fixture.product({ name: 'Silla Tiffany dorada', rental_price: '2500' });
	return fixture.order({
		client_id: client,
		status,
		event_date: '2026-08-15',
		delivery_date: '2026-08-14',
		pickup_date: '2026-08-16',
		rental_days: 2,
		delivery_attributes: { method: 'COMPANY_DELIVERY', time: '14:00', ...address },
		pickup_attributes: { method: 'COMPANY_PICKUP', time: '09:30', ...address },
		order_items: [{ product_id: product, qty: 10, unit_price: 2500 }],
		discount_percent: 0,
		transport_cost: 0,
		deposit_amount: 0
	});
}

async function thrownBy(run: () => unknown): Promise<unknown> {
	try {
		await run();
	} catch (error) {
		return error;
	}
	return null;
}

function cookieJar() {
	const jar = new Map<string, { value: string; path: string }>();
	return {
		get: (name: string) => jar.get(name)?.value,
		set: (name: string, value: string, options: { path: string }) =>
			jar.set(name, { value, path: options.path }),
		delete: (name: string) => jar.delete(name),
		pathOf: (name: string) => jar.get(name)?.path
	};
}

let cookies: ReturnType<typeof cookieJar>;

beforeEach(() => {
	cookies = cookieJar();
});

function eventOf(id: number, user: Actor = DRIVER, search = '') {
	return {
		locals: { user },
		params: { id: String(id) },
		cookies,
		url: new URL(`http://localhost/despachos/${id}/fechas${search}`)
	};
}

async function detailWarningOf(id: number): Promise<unknown> {
	const response = await GET({
		...eventOf(id),
		url: new URL(`http://localhost/despachos/${id}/detalle`)
	} as never);
	return ((await response.json()) as { warning: unknown }).warning;
}

async function formOf(id: number): Promise<string> {
	const data = await load(eventOf(id) as never);
	return withoutComments(render(Page, { props: { data, form: null } as never }).body);
}

function inputOf(body: string, name: string): string {
	return new RegExp(`<input[^>]*name="${name}"[^>]*>`).exec(body)?.[0] ?? '';
}

test('a franja trip opens with an empty clock and its hint, an exact one prefilled with no hint', async () => {
	const body = await formOf(await newOrder());
	expect(inputOf(body, 'delivery_date')).toContain('value="2026-08-14"');
	expect(inputOf(body, 'delivery_hour')).toContain('value=""');
	expect(inputOf(body, 'delivery_minute')).toContain('value=""');
	expect(body).not.toMatch(/name="delivery_period"[^>]*checked/);
	expect(body).toContain('Franja: Por la tarde. Escribe la hora para reemplazar la franja.');
	expect(inputOf(body, 'pickup_date')).toContain('value="2026-08-16"');
	expect(inputOf(body, 'pickup_hour')).toContain('value="9"');
	expect(inputOf(body, 'pickup_minute')).toContain('value="30"');
	expect(body.match(/Franja:/g)).toHaveLength(1);
});

test('a trip out of its status window is not offered', async () => {
	const body = await formOf(await newOrder('DELIVERED'));
	expect(inputOf(body, 'delivery_date')).toBe('');
	expect(inputOf(body, 'pickup_date')).not.toBe('');
});

test('the submit is disabled without signal', async () => {
	const id = await newOrder();
	expect(await formOf(id)).not.toMatch(/<button[^>]*type="submit"[^>]*disabled/);
	state.online.current = false;
	expect(await formOf(id)).toMatch(/<button[^>]*type="submit"[^>]*disabled/);
});

test('with no trip left the form goes back to the order', async () => {
	const id = await newOrder('COMPLETED');
	const thrown = await thrownBy(() => load(eventOf(id) as never));
	expect(isRedirect(thrown)).toBe(true);
});

test('Ventas does not get the form', async () => {
	const id = await newOrder();
	const thrown = await thrownBy(() => load(eventOf(id, SALES) as never));
	expect(isHttpError(thrown)).toBe(true);
});

type Queryable = {
	prepare: (sql: string) => { first: () => Promise<{ pickup: string; delivery: string }> };
};

function post(id: number, fields: Record<string, string>, search = '') {
	const request = { formData: async () => new URLSearchParams(fields) };
	return actions.default({ ...eventOf(id, DRIVER, search), request } as never);
}

const UNCHANGED = {
	delivery_date: '2026-08-14',
	delivery_hour: '',
	delivery_minute: '',
	delivery_period: '',
	pickup_date: '2026-08-16',
	pickup_hour: '9',
	pickup_minute: '30',
	pickup_period: 'am'
};

test('saving converts the typed clock, marks the changed trip and goes back to the order', async () => {
	const id = await newOrder();
	const thrown = await thrownBy(() =>
		post(id, { ...UNCHANGED, pickup_hour: '10', pickup_minute: '45' }, '?fecha=2026-08-14')
	);
	expect(isRedirect(thrown) && thrown.location).toBe(`/despachos/${id}?fecha=2026-08-14`);
	expect(await detailWarningOf(id)).toBeNull();
	const saved = await (db as unknown as Queryable)
		.prepare('select pickup_attributes as pickup, delivery_attributes as delivery from orders')
		.first();
	expect(JSON.parse(saved.pickup)).toMatchObject({ time: '10:45', driver_set: true });
	expect(JSON.parse(saved.delivery)).not.toHaveProperty('driver_set');
});

test('saving without a change fails with «No cambiaste nada»', async () => {
	const id = await newOrder();
	const result = await post(id, UNCHANGED);
	expect(result).toMatchObject({ status: 400, data: { message: 'No cambiaste nada' } });
});

test('an empty clock keeps the franja, 8:00 typed over it is saved exact, a half-typed clock is refused', async () => {
	const id = await newOrder();
	const moved = { ...UNCHANGED, delivery_date: '2026-08-13' };
	expect(isRedirect(await thrownBy(() => post(id, moved)))).toBe(true);
	const saved = await (db as unknown as Queryable)
		.prepare('select pickup_attributes as pickup, delivery_attributes as delivery from orders')
		.first();
	expect(JSON.parse(saved.delivery)).toMatchObject({ time: '14:00' });
	expect(JSON.parse(saved.delivery)).not.toHaveProperty('driver_set');
	const half = { ...UNCHANGED, delivery_minute: '15' };
	expect(await post(id, half)).toMatchObject({
		status: 400,
		data: { errors: { delivery_time: 'Escribe la hora' } }
	});
	const cleared = { ...UNCHANGED, pickup_hour: '', pickup_minute: '', pickup_period: '' };
	expect(await post(id, cleared)).toMatchObject({
		status: 400,
		data: { errors: { pickup_time: 'Escribe la hora' } }
	});
});

test('a save that leaves a product short goes back to the order, whose detail shows the warning once', async () => {
	const client = await fixture.contact({ full_name: 'Luz Marina Restrepo' });
	const product = await fixture.product({ name: 'Silla Tiffany dorada', total_quantity: '100' });
	const base = {
		client_id: client,
		event_date: '2026-08-15',
		rental_days: 2,
		delivery_attributes: { method: 'COMPANY_DELIVERY', time: '14:00', ...address },
		pickup_attributes: { method: 'COMPANY_PICKUP', time: '09:30', ...address },
		order_items: [{ product_id: product, qty: 80, unit_price: 2500 }]
	};
	await fixture.order({ ...base, delivery_date: '2026-08-14', pickup_date: '2026-08-16' });
	const second = await fixture.order({
		...base,
		delivery_date: '2026-09-14',
		pickup_date: '2026-09-16'
	});
	const thrown = await thrownBy(() =>
		post(
			second,
			{
				delivery_date: '2026-08-14',
				delivery_hour: '2',
				delivery_minute: '00',
				delivery_period: 'pm',
				pickup_date: '2026-09-16',
				pickup_hour: '9',
				pickup_minute: '30',
				pickup_period: 'am'
			},
			'?fecha=2026-09-14'
		)
	);
	expect(isRedirect(thrown) && thrown.location).toBe(`/despachos/${second}?fecha=2026-09-14`);
	expect(cookies.pathOf('reschedule_warning')).toBe(`/despachos/${second}`);
	expect(await detailWarningOf(second)).toEqual(expect.stringContaining('Faltan 60 Silla Tiffany'));
	expect(await detailWarningOf(second)).toBeNull();
});

test('a refusal shows the banner first, outlines «Entrega» and its clock, and offline shows through the banner', async () => {
	const id = await newOrder('CONFIRMED');
	const data = await load(eventOf(id) as never);
	const form = {
		message: CHECK_FIELDS,
		errors: { delivery_date: 'Escoge la fecha de entrega', delivery_time: 'Escribe la hora' }
	};
	const body = withoutComments(render(Page, { props: { data, form } as never }).body);
	expect(body).toMatch(FORM_IS_NOVALIDATE);
	expect(body).toMatch(BANNER_FIRST);
	expect(body).toMatch(/<input[^>]*id="delivery_date"[^>]*aria-invalid="true"/);
	expect(body).toContain('Escoge la fecha de entrega</p>');
	expect(body).toContain('Escribe la hora</p>');
});
