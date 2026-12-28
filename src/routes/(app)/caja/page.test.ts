import { isHttpError, isRedirect } from '@sveltejs/kit';
import { render } from 'svelte/server';
import { beforeEach, expect, test, vi } from 'vitest';
import { createFixture, DRIVER, MANAGER, SALES, WAREHOUSE } from '#lib/server/db/fixture.ts';
import { useTestEnvironment } from '#lib/server/test-workers.ts';
import { movementStatements, recordMovement, recordOffset } from '#lib/server/services/cash.ts';
import { searchFormLayout, withoutComments } from '#lib/test-html.ts';
import * as route from './+page.server';
import Page from './+page.svelte';
import { PAGE_SIZE } from '#lib/server/query.ts';

const state = vi.hoisted(() => ({ page: { url: new URL('http://localhost/caja') } }));
vi.mock('$app/state', () => state);

let db: D1Database;

beforeEach(async () => {
	({ db } = createFixture());
	useTestEnvironment({ DB: db });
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
		url: new URL(`http://localhost/caja${search}`)
	};
}

async function bookOf(
	search = '?desde=2026-10-01&hasta=2026-10-31',
	user = MANAGER
): Promise<string> {
	const data = await route.load(eventFor(search, user) as never);
	state.page.url = new URL(`http://localhost/caja${search}`);
	return withoutComments(render(Page, { props: { data } as never }).body);
}

test('the book filters by «Desde», «Hasta», «Nombre o descripción», «Método» and «Concepto»', async () => {
	const html = await bookOf();
	const labels = [...html.matchAll(/<label[^>]*>\s*([^<]+?)\s*</g)].map(([, label]) => label);
	expect(new Set(labels)).toEqual(
		new Set(['Desde', 'Hasta', 'Nombre o descripción', 'Método', 'Concepto'])
	);
	expect(html).not.toMatch(/name="(tipo|pedido|empleado|minimo|maximo)"/);
	expect(html).toMatch(/<select[^>]*name="concepto"/);
	expect(html).toMatch(/<option value=""[^>]*selected[^>]*>\s*Todos\s*<\/option>/);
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
	const html = await bookOf('?desde=2026-10-01&hasta=2026-10-31&tipo=IN&empleado=ana');
	expect(html).toContain('href="/caja/1"');
	expect(html).toContain('href="/caja/2"');
});

function conceptSelectOf(html: string): string {
	return html.match(/<select[^>]*name="concepto"[\s\S]*?<\/select>/)?.[0] ?? '';
}

function optionsOf(html: string): string[] {
	return [...conceptSelectOf(html).matchAll(/<option[^>]*>\s*([^<]+?)\s*<\/option>/g)].map(
		([, label]) => label
	);
}

function selectedOf(html: string): string | undefined {
	return conceptSelectOf(html).match(/<option[^>]*selected[^>]*>\s*([^<]+?)\s*<\/option>/)?.[1];
}

test('a single-concept profit-and-loss line opens the book with its concept selected', async () => {
	const html = await bookOf('?desde=2026-10-01&hasta=2026-10-31&concepto=OTHER_INCOME');
	expect(html).toContain('href="/caja/2"');
	expect(html).not.toContain('href="/caja/1"');
	expect(selectedOf(html)).toBe('Otro ingreso');
	expect(optionsOf(html).slice(0, 3)).toEqual(['Todos', 'Arriendo', 'Cargo por cancelación']);
});

test('a multi-concept line adds its joined option right after «Todos», selected; it is offered only then', async () => {
	const search = '?desde=2026-10-01&hasta=2026-10-31&concepto=OTHER_INCOME,OTHER_EXPENSE';
	const html = await bookOf(search);
	expect(html).toContain('href="/caja/1"');
	expect(html).toContain('href="/caja/2"');
	expect(optionsOf(html).slice(0, 2)).toEqual(['Todos', 'Otro ingreso + Otro egreso']);
	expect(selectedOf(html)).toBe('Otro ingreso + Otro egreso');
	expect(await bookOf()).not.toContain(' + ');
	const old = await bookOf(
		'?desde=2026-10-01&hasta=2026-10-31&concepto=OTHER_INCOME&concepto=BOGUS'
	);
	expect(selectedOf(old)).toBe('Otro ingreso');
	expect(old).not.toContain('href="/caja/1"');
});

test('choosing «Todos» clears the concept, totals included', async () => {
	const html = await bookOf('?desde=2026-10-01&hasta=2026-10-31&concepto=');
	expect(html).toContain('href="/caja/1"');
	expect(html).toContain('href="/caja/2"');
	expect(selectedOf(html)).toBe('Todos');
	expect(html).toMatch(/Salidas<\/div>\s*<div class="stat__value[^"]*">\$\s*48\.500/);
});

test('the concept is remembered with the other filters and shown selected on reopening Caja', async () => {
	const jar = new Map<string, string>();
	const remembering = {
		get: (name: string) => jar.get(name),
		set: (name: string, value: string) => jar.set(name, value),
		delete: (name: string) => jar.delete(name)
	};
	const eventWith = (search: string) => ({ ...eventFor(search), cookies: remembering });
	await route.load(eventWith('?desde=2026-10-01&hasta=2026-10-31&concepto=OTHER_INCOME') as never);
	const thrown = await Promise.resolve()
		.then(() => route.load(eventWith('') as never))
		.catch((error: unknown) => error);
	if (!isRedirect(thrown)) {
		throw new Error('Caja from the menu should open on the remembered filters');
	}
	const html = await bookOf(new URL(thrown.location, 'http://localhost').search);
	expect(selectedOf(html)).toBe('Otro ingreso');
	expect(html).not.toContain('href="/caja/1"');
});

test('the search is always there, with «Limpiar filtros» only once the URL carries a filter', async () => {
	const html = await bookOf('');
	expect(html).toMatch(/<form class="search-form[^"]*" method="GET"/);
	expect(searchFormLayout(html)).toEqual({
		rows: [
			['Desde', 'Hasta'],
			['Nombre o descripción', 'Método', 'Concepto']
		],
		endsWithSubmit: true
	});
	expect(html).not.toContain('Limpiar');
	expect(html).not.toContain('búsqueda (');
	expect(await bookOf('?texto=sillas')).toMatch(/href="\/caja\?limpiar"[^>]*>Limpiar filtros</);
});

test('each row opens its movement; no detail panel, no note actions', async () => {
	const html = await bookOf();
	expect(html).not.toContain('Notas internas');
	expect(html).not.toContain('Selecciona un movimiento');
	expect('actions' in route).toBe(false);
});

test('«Registrar» in the header opens the entry form, none at the bottom', async () => {
	const html = await bookOf();
	expect(html).toMatch(/class="list-action[^"]*" href="\/pagos"[\s\S]*Registrar/);
	expect(html).not.toContain('screen__action');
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
	expect(html).not.toContain('href="/pagos"');
	for (const user of [WAREHOUSE, DRIVER]) {
		const thrown = await Promise.resolve()
			.then(() => route.load(eventFor('', user) as never))
			.catch((error: unknown) => error);
		expect(isHttpError(thrown, 403)).toBe(true);
	}
});

test('SALES never reads a payroll movement; asking for its concept reads as the rest of the book', async () => {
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
	const asked = await bookOf(`${period}&concepto=PAYROLL`, SALES);
	expect(asked).not.toContain('href="/caja/3"');
	expect(asked).toContain('href="/caja/1"');
	expect(selectedOf(asked)).toBe('Todos');
	const joined = await bookOf(`${period}&concepto=PAYROLL,OTHER_INCOME`, SALES);
	expect(joined).toContain('href="/caja/2"');
	expect(joined).not.toMatch(/href="\/caja\/[13]"/);
	expect(selectedOf(joined)).toBe('Otro ingreso');
	expect(optionsOf(joined)).not.toContain('Pago de nómina + Otro ingreso');
	expect(await bookOf(`${period}&concepto=PAYROLL`)).toContain('href="/caja/3"');
	expect(optionsOf(await bookOf(period, SALES))).not.toContain('Pago de nómina');
	expect(optionsOf(await bookOf(period))).toContain('Pago de nómina');
});

test('a range of more than a page of movements is paged, its count reading the page', async () => {
	const expense = {
		direction: 'OUT',
		description: 'Compra de bolsas',
		payee: 'Almacén Éxito Laureles',
		payment_method: 'CASH',
		amount: '$1.000',
		movement_date: '2026-10-21'
	};
	for (let count = 0; count < PAGE_SIZE; count++) {
		await recordMovement(db, expense, MANAGER);
	}
	const first = await bookOf();
	expect(first).toMatch(/52 movimientos · página 1 de 2\b/);
	expect(first).toContain('aria-label="Páginas"');
	expect(first).toMatch(/href="\?desde=2026-10-01&amp;hasta=2026-10-31&amp;pagina=2"/);
	const second = await bookOf('?desde=2026-10-01&hasta=2026-10-31&pagina=2');
	expect(second).toMatch(/52 movimientos · página 2 de 2\b/);
	expect(second).toContain('href="/caja/1"');
	expect(second).toMatch(/Salidas<\/div>\s*<div class="stat__value[^"]*">\$\s*98\.500/);
	expect(await bookOf('?desde=2026-10-20&hasta=2026-10-20')).toMatch(/2 movimientos · /);
	expect(await bookOf('?desde=2026-10-20&hasta=2026-10-20')).not.toContain('página');
});

test('the method narrows the book and its band, and the meta line names it', async () => {
	const period = '?desde=2026-10-01&hasta=2026-10-31';
	const all = await bookOf(period);
	expect(all).toContain('Todos los métodos');
	expect(all).toMatch(/<select[^>]*name="metodo"[\s\S]*?Transferencia[\s\S]*?<\/select>/);
	const html = await bookOf(`${period}&metodo=TRANSFER`);
	expect(html).not.toContain('href="/caja/1"');
	expect(html).not.toContain('href="/caja/2"');
	expect(html).toMatch(/Salidas<\/div>\s*<div class="stat__value[^"]*">\$\s*0</);
	expect(html).toContain('· Transferencia</p>');
	expect(html).not.toContain('Todos los métodos');
	const cash = await bookOf(`${period}&metodo=CASH`);
	expect(cash).toContain('href="/caja/1"');
	expect(cash).toMatch(/Salidas<\/div>\s*<div class="stat__value[^"]*">\$\s*48\.500/);
});

test('the method is remembered with the other filters', async () => {
	const jar = new Map<string, string>();
	const remembering = {
		get: (name: string) => jar.get(name),
		set: (name: string, value: string) => jar.set(name, value),
		delete: (name: string) => jar.delete(name)
	};
	const eventWith = (search: string) => ({ ...eventFor(search), cookies: remembering });
	await route.load(eventWith('?desde=2026-10-01&hasta=2026-10-31&metodo=TRANSFER') as never);
	const thrown = await Promise.resolve()
		.then(() => route.load(eventWith('') as never))
		.catch((error: unknown) => error);
	if (!isRedirect(thrown)) {
		throw new Error('Caja from the menu should open on the remembered filters');
	}
	expect(new URL(thrown.location, 'http://localhost').searchParams.get('metodo')).toBe('TRANSFER');
});

test('rows are grouped under a day heading, each one a link with its recibo, method and who recorded it', async () => {
	const html = await bookOf();
	expect(html).not.toContain('<table');
	expect(html).toMatch(/<h2[^>]*>\s*Mar 20 oct 2026\s*<\/h2>/);
	expect(html).toMatch(
		/<a[^>]*href="\/caja\/2"[^>]*>[\s\S]*?Otro ingreso[\s\S]*?Recibo 0001 · Efectivo · Registró manager[\s\S]*?<\/a>/
	);
	expect(html).toMatch(/<a[^>]*href="\/caja\/1"[^>]*>[\s\S]*?Registró manager/);
});

test('a movimiento contrario reads «Contrario de #N» and the movement it corrects is «Corregido»', async () => {
	await recordOffset(
		db,
		{
			reverses_id: '1',
			description: 'Corrige el comprobante',
			payee: 'Almacén Éxito Laureles',
			payment_method: 'CASH',
			movement_date: '2026-10-21',
			notes: ''
		},
		MANAGER
	);
	const html = await bookOf();
	expect(html).toMatch(/<a[^>]*href="\/caja\/3"[^>]*>[\s\S]*?Contrario de #0001/);
	const corrected = html.match(/<a[^>]*href="\/caja\/1"[\s\S]*?<\/a>/)?.[0] ?? '';
	expect(corrected).toContain('Corregido');
	expect(html.match(/Corregido/g)).toHaveLength(1);
});
