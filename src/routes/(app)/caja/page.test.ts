import { isHttpError, isRedirect } from '@sveltejs/kit';
import { render } from 'svelte/server';
import { beforeEach, expect, test } from 'vitest';
import { createFixture, DRIVER, MANAGER, SALES, WAREHOUSE } from '$lib/server/db/fixture';
import { movementStatements, recordMovement } from '$lib/server/services/cash';
import { withoutComments } from '$lib/test-html';
import * as route from './+page.server';
import Page from './+page.svelte';

let db: D1Database;

beforeEach(async () => {
	({ db } = createFixture());
	const expense = {
		direction: 'OUT',
		description: 'Compra de jabón y desinfectante',
		payee: 'Almacén Éxito Laureles',
		payment_method: 'CASH',
		amount: '$48.500',
		movement_date: '2026-10-20'
	};
	await recordMovement(db, expense, MANAGER);
	await recordMovement(
		db,
		{ ...expense, direction: 'IN', description: 'Venta de sillas', payee: 'Silvia Ruiz' },
		MANAGER
	);
});

const cookies = { get: () => undefined, set: () => {}, delete: () => {} };

function eventFor(search: string, user = MANAGER) {
	return {
		cookies,
		locals: { user },
		platform: { env: { DB: db } },
		url: new URL(`http://localhost/caja${search}`)
	};
}

async function bookOf(
	search = '?desde=2026-10-01&hasta=2026-10-31',
	user = MANAGER
): Promise<string> {
	const data = await route.load(eventFor(search, user) as never);
	return withoutComments(render(Page, { props: { data } as never }).body);
}

test('the book filters only by «Desde», «Hasta» and «Nombre o descripción»', async () => {
	const html = await bookOf();
	const labels = [...html.matchAll(/<label[^>]*>\s*([^<]+?)\s*</g)].map(([, label]) => label);
	expect(new Set(labels)).toEqual(new Set(['Desde', 'Hasta', 'Nombre o descripción']));
	expect(html).not.toMatch(/name="(tipo|concepto|metodo|pedido|empleado|minimo|maximo)"/);
});

test('the name or description narrows the book and its totals', async () => {
	const html = await bookOf('?desde=2026-10-01&hasta=2026-10-31&texto=sillas');
	expect(html).toContain('href="/caja/2"');
	expect(html).not.toContain('href="/caja/1"');
	expect(html).toMatch(/Entradas<\/div>\s*<div class="stat__value[^"]*">\$\s*48\.500/);
	expect(html).toMatch(/Salidas<\/div>\s*<div class="stat__value[^"]*">\$\s*0</);
	expect(html).toContain('Neto');
});

test('a filter the screen no longer has narrows nothing and is no error', async () => {
	const html = await bookOf('?desde=2026-10-01&hasta=2026-10-31&tipo=IN&metodo=TRANSFER');
	expect(html).toContain('href="/caja/1"');
	expect(html).toContain('href="/caja/2"');
});

test('a profit-and-loss line opens the book on its concepts until the next search', async () => {
	const html = await bookOf('?desde=2026-10-01&hasta=2026-10-31&concepto=OTHER_INCOME');
	expect(html).toContain('href="/caja/2"');
	expect(html).not.toContain('href="/caja/1"');
	expect(html).not.toContain('name="concepto"');
});

test('the search is always there, sent with its «Buscar» icon, with no «Limpiar filtros»', async () => {
	const html = await bookOf();
	expect(html).toMatch(/<form class="search-form[^"]*" method="GET"/);
	expect(html).toMatch(/<button[^>]*type="submit"[^>]*aria-label="Buscar"/);
	expect(html).not.toContain('Limpiar');
	expect(html).not.toContain('búsqueda (');
});

test('each row opens its movement; no detail panel, no note actions', async () => {
	const html = await bookOf();
	expect(html).not.toContain('Notas internas');
	expect(html).not.toContain('Selecciona un movimiento');
	expect('actions' in route).toBe(false);
});

test('«Registrar» at the bottom opens the entry form', async () => {
	expect(await bookOf()).toMatch(
		/<div class="screen__action">[\s\S]*href="\/caja\/registrar"[\s\S]*Registrar/
	);
});

test('an old link to a movement in the book opens its own page', async () => {
	const thrown = await Promise.resolve()
		.then(() => route.load(eventFor('?desde=2026-10-01&movimiento=2&aviso=editado') as never))
		.catch((error: unknown) => error);
	expect(isRedirect(thrown) && [thrown.status, thrown.location]).toEqual([308, '/caja/2']);
});

test('SALES opens the book without its totals or «Registrar»; the warehouse and the driver never', async () => {
	const html = await bookOf(undefined, SALES);
	expect(html).toContain('href="/caja/1"');
	expect(html).not.toMatch(/Entradas|Salidas|Neto|stat-grid/);
	expect(html).not.toContain('href="/caja/registrar"');
	for (const user of [WAREHOUSE, DRIVER]) {
		const thrown = await Promise.resolve()
			.then(() => route.load(eventFor('', user) as never))
			.catch((error: unknown) => error);
		expect(isHttpError(thrown, 403)).toBe(true);
	}
});

test('SALES never reads a payroll movement, even asking for its concept', async () => {
	const payroll = {
		concept: 'PAYROLL',
		payment_method: 'TRANSFER',
		amount: -480000,
		movement_date: '2026-10-17',
		entity_type: 'PAYROLL_RUN',
		entity_id: 1,
		attributes: {}
	} as const;
	await db.batch(movementStatements(db, MANAGER, payroll));
	const period = '?desde=2026-10-01&hasta=2026-10-31';
	expect(await bookOf(period, SALES)).not.toContain('href="/caja/3"');
	expect(await bookOf(`${period}&concepto=PAYROLL`, SALES)).not.toMatch(/href="\/caja\/\d/);
	expect(await bookOf(`${period}&concepto=PAYROLL`)).toContain('href="/caja/3"');
});
