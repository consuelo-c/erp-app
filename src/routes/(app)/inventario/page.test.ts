import { isHttpError, isRedirect } from '@sveltejs/kit';
import { render } from 'svelte/server';
import { beforeEach, expect, test, vi } from 'vitest';
import type { Actor } from '#lib/server/actor.ts';
import { ADMIN, createFixture, DRIVER, MANAGER, SALES, WAREHOUSE } from '#lib/server/db/fixture.ts';
import { useTestEnvironment } from '#lib/server/test-workers.ts';
import { reportIncident } from '#lib/server/services/incidents.ts';
import { submitCount } from '#lib/server/services/inventory.ts';
import { withoutComments } from '#lib/test-html.ts';
import { load } from './+page.server';
import Page from './+page.svelte';
import { actions as newActions } from './nuevo/+page.server';
import { load as loadNew } from './nuevo/+page.server';
import NewPage from './nuevo/+page.svelte';
import { load as loadCount } from './[id]/+page.server';
import CountPage from './[id]/+page.svelte';

const state = vi.hoisted(() => ({ page: { url: new URL('http://localhost/inventario') } }));
vi.mock('$app/state', () => state);

let db: D1Database;
let fixture: ReturnType<typeof createFixture>;
let chair: number;
let countId: number;

beforeEach(async () => {
	fixture = createFixture();
	useTestEnvironment({ DB: fixture.db });
	({ db } = fixture);
	chair = await fixture.product({
		name: 'Silla Tiffany dorada',
		rental_price: '1.000',
		total_quantity: '800'
	});
	const sent = await submitCount(
		db,
		{ items: [{ product_id: chair, counted_qty: 790 }] },
		WAREHOUSE
	);
	countId = sent.ok ? sent.id : 0;
});

const cookies = { get: () => undefined, set: () => {}, delete: () => {} };

function eventFor(path: string, user: Actor | null, extra: object = {}) {
	return {
		cookies,
		locals: { user },
		url: new URL(`http://localhost/inventario${path}`),
		params: { id: String(countId) },
		...extra
	};
}

async function listOf(search = '', user: Actor = MANAGER): Promise<string> {
	const data = await load(eventFor(search, user) as never);
	return withoutComments(render(Page, { props: { data } as never }).body);
}

test('every counting role sees the list: Fecha, Producto, Contado, Contado por and Estado', async () => {
	for (const actor of [MANAGER, WAREHOUSE, DRIVER]) {
		const html = await listOf('', actor);
		expect(html).toMatch(/Fecha[\s\S]*Producto[\s\S]*Contado[\s\S]*Contado por[\s\S]*Estado/);
		expect(html).not.toContain('Conteo #');
		expect(html).not.toContain('Productos');
		expect(html).toContain('Silla Tiffany dorada');
		expect(html).toMatch(/>\d{1,2} [a-z]{3} \d{4}</);
		expect(html).toMatch(/class="num[^"]*"[^>]*>\s*790\s*</);
		expect(html).toContain('warehouse');
		expect(html).toContain('Pendiente');
	}
});

test('only roles that can review link a row to its count', async () => {
	for (const actor of [ADMIN, MANAGER]) {
		const html = await listOf('', actor);
		expect(html).toMatch(new RegExp(`href="/inventario/${countId}"[^>]*><b>Silla Tiffany dorada`));
	}
	for (const actor of [WAREHOUSE, DRIVER]) {
		const html = await listOf('', actor);
		expect(html).not.toContain(`href="/inventario/${countId}"`);
		expect(html).not.toContain('row-link');
		expect(html).toContain('Silla Tiffany dorada');
	}
});

test('Contado shows the corrected quantity when the reviewer set one', async () => {
	await db
		.prepare('update inventory_counts set inventory_items = ? where id = ?')
		.bind(
			JSON.stringify([
				{
					product_id: chair,
					name: 'Silla Tiffany dorada',
					system_qty: 800,
					counted_qty: 790,
					corrected_qty: 785
				}
			]),
			countId
		)
		.run();
	const html = await listOf();
	expect(html).toMatch(/class="num[^"]*"[^>]*>\s*785\s*</);
	expect(html).not.toMatch(/class="num[^"]*"[^>]*>\s*790\s*</);
});

test('a stale count reads «Desactualizado»', async () => {
	await db.prepare('update products set total_quantity = 700 where id = ?').bind(chair).run();
	expect(await listOf()).toContain('Desactualizado');
});

test('overlapping pending counts warn with one or several counts', async () => {
	const send = (qty: number) =>
		submitCount(db, { items: [{ product_id: chair, counted_qty: qty }] }, WAREHOUSE);
	await send(791);
	expect(await listOf()).toContain('⚠ Hay otro conteo pendiente de este producto');
	await send(792);
	const html = await listOf();
	expect(html).toContain('⚠ Hay 2 conteos pendientes de este producto');
});

test('«Nuevo conteo» sits by the title and opens /inventario/nuevo', async () => {
	const html = await listOf();
	expect(html).toMatch(
		/<h1[\s\S]*Conteos[\s\S]*href="\/inventario\/nuevo"[^>]*>[\s\S]*Nuevo conteo/
	);
	expect(html).not.toContain('screen__action');
});

test('the filters are Desde, Hasta, text and Estado, and they narrow the list', async () => {
	const html = await listOf();
	for (const label of ['Desde', 'Hasta', 'Estado', 'Todos', 'Pendiente', 'Aprobado', 'Rechazado']) {
		expect(html).toContain(label);
	}
	expect(html).toContain('Revertido');
	expect(await listOf('?texto=zzz')).toContain('Ningún conteo coincide');
	expect(await listOf('?estado=APPROVED')).toContain('Ningún conteo coincide');
	expect(await listOf('?texto=tiffany')).toContain(`href="/inventario/${countId}"`);
});

test('sales does not open the list', async () => {
	const thrown = await Promise.resolve(load(eventFor('', SALES) as never)).catch(
		(error: unknown) => error
	);
	expect(isHttpError(thrown, 403)).toBe(true);
});

test('/inventario/nuevo has no «Guardar y aprobar», and sending redirects to the list', async () => {
	for (const actor of [MANAGER, WAREHOUSE]) {
		const data = await loadNew(eventFor('/nuevo', actor) as never);
		const html = withoutComments(render(NewPage, { props: { data, form: null } as never }).body);
		expect(html).toContain('Enviar para aprobación');
		expect(html).not.toContain('Guardar y aprobar');
	}
	const body = new FormData();
	body.set('items', JSON.stringify([{ product_id: chair, counted_qty: 700 }]));
	const request = new Request('http://localhost/inventario/nuevo?/enviar', {
		method: 'POST',
		body
	});
	const thrown = await Promise.resolve(
		newActions.enviar!(eventFor('/nuevo', MANAGER, { request }) as never)
	).catch((error: unknown) => error);
	expect(isRedirect(thrown)).toBe(true);
	expect(thrown).toMatchObject({ status: 303, location: '/inventario' });
});

async function newPage(form: unknown = null): Promise<string> {
	const data = await loadNew(eventFor('/nuevo', MANAGER) as never);
	return withoutComments(render(NewPage, { props: { data, form } as never }).body);
}

async function reportChairs(outcome: string, qty: number) {
	const client = await fixture.contact({ full_name: 'Luz Marina Restrepo' });
	const address = { address_1: 'Calle 10 # 43-12', address_2: null };
	const order = await fixture.order({
		client_id: client,
		client_name: 'Luz Marina Restrepo',
		event_date: '2026-08-15',
		delivery_date: '2026-08-14',
		pickup_date: '2026-08-16',
		rental_days: 2,
		delivery_attributes: { method: 'COMPANY_DELIVERY', time: '14:00', ...address },
		pickup_attributes: { method: 'COMPANY_PICKUP', time: '08:00', ...address },
		order_items: [{ product_id: chair, qty: 50, unit_price: 2500 }],
		transport_cost: 0,
		deposit_amount: 0,
		status: 'DELIVERED'
	});
	await reportIncident(
		db,
		{
			order_id: order,
			incident_description: 'No volvieron',
			items: [{ product_id: chair, qty, outcome }]
		},
		DRIVER
	);
	return order;
}

test('/inventario/nuevo opens the names-only picker and has no search box or row yet', async () => {
	const html = await newPage();
	expect(html).toContain('Buscar producto para contar…');
	expect(html).toContain('1 productos en el catálogo');
	expect(html).not.toContain('Buscar otro producto');
	expect(html).not.toContain('Contado');
});

test('«Sugeridos» is a read-only list: totals per outcome, zeros left out, orders sorted', async () => {
	expect(await newPage()).toContain('No hay novedades');
	const first = await reportChairs('LOST', 2);
	const second = await reportChairs('RECOVERABLE', 1);
	const html = await newPage();
	expect(html).toContain('Productos con novedades recientes.');
	expect(html).toContain(
		`Silla Tiffany dorada (Perdido 2, Recuperable 1 · Pedidos #${first}, #${second})`
	);
	expect(html).not.toContain('Inservible');
	expect(html).not.toMatch(/<li[^>]*>\s*<button/);
});

test('sending with no product shows «Elige el producto que contaste»', async () => {
	const body = new FormData();
	body.set('items', '[]');
	const request = new Request('http://localhost/inventario/nuevo?/enviar', {
		method: 'POST',
		body
	});
	const result = await newActions.enviar!(eventFor('/nuevo', MANAGER, { request }) as never);
	expect(result).toMatchObject({
		status: 400,
		data: { errors: { items: 'Elige el producto que contaste' } }
	});
	const html = await newPage((result as { data: unknown }).data);
	expect(html).toContain('Elige el producto que contaste');
});

async function detailOf(user: Actor): Promise<string> {
	const data = await loadCount(eventFor('/' + countId, user) as never);
	return withoutComments(render(CountPage, { props: { data, form: null } as never }).body);
}

test('a reviewer opens the count with its actions', async () => {
	const html = await detailOf(MANAGER);
	expect(html).toContain('Aprobar');
	expect(html).toContain('Rechazar');
	expect(html).toContain('Corregido');
});

test('Bodega and Conductor open the count read-only', async () => {
	for (const actor of [WAREHOUSE, DRIVER]) {
		const html = await detailOf(actor);
		expect(html).toContain('Silla Tiffany dorada');
		expect(html).not.toContain('Aprobar');
		expect(html).not.toContain('Rechazar');
		expect(html).not.toContain('Revertir');
	}
});

test('a missing count is a 404 and sales gets a 403', async () => {
	const missing = await Promise.resolve(
		loadCount(eventFor('/99', MANAGER, { params: { id: '99' } }) as never)
	).catch((error: unknown) => error);
	expect(isHttpError(missing, 404)).toBe(true);
	const refused = await Promise.resolve(loadCount(eventFor('/1', SALES) as never)).catch(
		(error: unknown) => error
	);
	expect(isHttpError(refused, 403)).toBe(true);
});
