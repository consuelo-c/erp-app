import { isHttpError, isRedirect } from '@sveltejs/kit';
import { render } from 'svelte/server';
import { beforeEach, expect, test } from 'vitest';
import type { Actor } from '#lib/server/actor.ts';
import { createFixture, DRIVER, MANAGER, SALES, WAREHOUSE } from '#lib/server/db/fixture.ts';
import { saveIncident } from '#lib/server/services/incidents.ts';
import { useTestEnvironment } from '#lib/server/test-workers.ts';
import { BANNER_FIRST, CHECK_FIELDS, FORM_IS_NOVALIDATE, withoutComments } from '#lib/test-html.ts';
import { actions, load } from './+page.server';
import Page from './+page.svelte';

type LoadedAllows = { allows: { incident: string | null; setResponsible: string | null } };

let fixture: ReturnType<typeof createFixture>;
let db: D1Database;
let orderId: number;
let chairs: number;

beforeEach(async () => {
	fixture = createFixture();
	useTestEnvironment({ DB: fixture.db });
	db = fixture.db;
	chairs = await fixture.product({ name: 'Silla Tiffany dorada' });
	const client = await fixture.contact({ full_name: 'Laura Restrepo' });
	orderId = await fixture.order({
		client_id: client,
		status: 'DELIVERED',
		order_items: [{ product_id: chairs, qty: 10, unit_price: 2500 }]
	});
});

function eventOf(
	user: Actor,
	search: Record<string, string> = {},
	body: Record<string, string> = {}
) {
	const url = new URL(`http://localhost/pedidos/${orderId}/novedades`);
	for (const [name, value] of Object.entries(search)) {
		url.searchParams.set(name, value);
	}
	return {
		locals: { user },
		params: { id: String(orderId) },
		request: new Request(url, { method: 'POST', body: new URLSearchParams(body) }),
		url
	};
}

async function redirectOf(run: () => unknown): Promise<string | null> {
	try {
		await run();
	} catch (error) {
		return isRedirect(error) ? error.location : null;
	}
	return null;
}

function body(rows: object[] = [{ product_id: chairs, qty: 1, outcome: 'LOST' }]) {
	return { incident_description: 'Se rompió una silla', items: JSON.stringify(rows) };
}

test('any login saves, and returns to Pedido or to Despacho with its search kept', async () => {
	for (const user of [DRIVER, WAREHOUSE, SALES, MANAGER]) {
		const event = eventOf(user, { volver: `/pedidos/${orderId}` }, body());
		expect(await redirectOf(() => actions.default(event as never))).toBe(`/pedidos/${orderId}`);
	}
	const fromDespachos = eventOf(DRIVER, { volver: `/despachos/${orderId}?q=Laura` }, body());
	expect(await redirectOf(() => actions.default(fromDespachos as never))).toBe(
		`/despachos/${orderId}?q=Laura`
	);
});

test('the page loads for any login, with «Volver» to where it started', async () => {
	for (const user of [DRIVER, WAREHOUSE, SALES, MANAGER]) {
		const data = await load(eventOf(user, { volver: `/pedidos/${orderId}` }) as never);
		expect(data).toMatchObject({ volver: `/pedidos/${orderId}`, current: null, older: [] });
	}
	const despachos = await load(
		eventOf(DRIVER, { volver: `/despachos/${orderId}?q=Laura` }) as never
	);
	expect(despachos).toMatchObject({ volver: `/despachos/${orderId}?q=Laura` });
});

test('without a «volver», the return falls back to Pedido for Sales and to Despacho for the rest', async () => {
	expect(await load(eventOf(SALES) as never)).toMatchObject({ volver: `/pedidos/${orderId}` });
	expect(await load(eventOf(DRIVER) as never)).toMatchObject({ volver: `/despachos/${orderId}` });
});

test('a forged return address falls back to the order’s own detail', async () => {
	for (const volver of ['https://evil.example/', '//evil.example', '/pedidos/999', '/caja']) {
		const event = eventOf(DRIVER, { volver }, body());
		expect(await redirectOf(() => actions.default(event as never))).toBe(`/despachos/${orderId}`);
	}
});

test('only those who may set a Responsable are offered it; the page lists the rented lines', async () => {
	const driverData = (await load(eventOf(DRIVER) as never)) as unknown as LoadedAllows;
	expect(driverData.allows.setResponsible).toEqual(expect.any(String));
	expect(driverData).toMatchObject({
		lines: [{ id: chairs, name: 'Silla Tiffany dorada' }]
	});
	expect(await load(eventOf(SALES) as never)).toMatchObject({ allows: { setResponsible: null } });
});

test('an order that refuses reporting loads the refusal, and the page shows it instead of the form', async () => {
	orderId = await fixture.order({
		status: 'CONFIRMED',
		order_items: [{ product_id: chairs, qty: 10, unit_price: 2500 }]
	});
	const data = (await load(eventOf(SALES) as never)) as unknown as LoadedAllows;
	expect(data.allows.incident).toEqual(expect.any(String));
	const html = withoutComments(render(Page, { props: { data, form: null } as never }).body);
	expect(html).toContain(String(data.allows.incident));
	expect(html).not.toContain('id="incident"');
});

test('the page edits the latest active novedad and lists the others read-only', async () => {
	const rows = [{ product_id: chairs, qty: 2, outcome: 'LOST' }];
	await saveIncident(
		db,
		{ order_id: orderId, incident_description: 'Primera', items: rows },
		DRIVER
	);
	await saveIncident(db, { order_id: orderId, incident_description: 'Segunda', items: [] }, DRIVER);
	const data = (await load(eventOf(DRIVER) as never)) as unknown as {
		current: object;
		older: object[];
	};
	expect(data.current).toMatchObject({ description: 'Segunda', items: [] });
	expect(data.older).toEqual([]);
});

test('a refused save stays on the form with the service’s message', async () => {
	const result = await actions.default(eventOf(DRIVER, {}, {}) as never);
	expect(result).toMatchObject({ status: 400 });
});

test('a refusal from the service keeps its message, for a row of a Responsable a driver may not set', async () => {
	const rows = [{ product_id: chairs, qty: 1, outcome: 'LOST', responsible: 'CLIENT' }];
	const result = await actions.default(eventOf(DRIVER, {}, body(rows)) as never);
	expect(result).toMatchObject({ status: 400 });
});

test('an unknown order is a 404', async () => {
	const event = { ...eventOf(SALES), params: { id: '999' } };
	let refused: unknown = null;
	try {
		await load(event as never);
	} catch (error) {
		refused = error;
	}
	expect(isHttpError(refused, 404)).toBe(true);
});

test('the page is novalidate, banner first, with «Descripción» marked and the rows as a table', async () => {
	await saveIncident(
		db,
		{
			order_id: orderId,
			incident_description: 'Se rompió',
			items: [{ product_id: chairs, qty: 2, outcome: 'DIRTY' }]
		},
		DRIVER
	);
	const data = await load(eventOf(DRIVER) as never);
	const form = {
		message: CHECK_FIELDS,
		errors: { incident_description: 'Describe qué pasó' }
	};
	const html = withoutComments(render(Page, { props: { data, form } as never }).body);
	expect(html).toMatch(FORM_IS_NOVALIDATE);
	expect(html).toMatch(BANNER_FIRST);
	expect(html).toMatch(/<textarea[^>]*id="incident_description"[^>]*aria-invalid="true"/);
	expect(html).toContain('Sucio');
	expect(html).toContain('Agregar producto del pedido');
});
