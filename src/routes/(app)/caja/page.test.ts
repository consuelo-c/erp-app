import { isHttpError, isRedirect } from '@sveltejs/kit';
import { render } from 'svelte/server';
import { beforeEach, expect, test, vi } from 'vitest';
import { createFixture, DRIVER, MANAGER, SALES, WAREHOUSE } from '#lib/server/db/fixture.ts';
import { useTestEnvironment } from '#lib/server/test-workers.ts';
import {
	type CashBook,
	movementStatements,
	recordMovement,
	recordOffset
} from '#lib/server/services/cash.ts';
import { searchFormLayout, withoutComments, linkTexts } from '#lib/test-html.ts';
import * as route from './+page.server';
import Page from './+page.svelte';
import Details from './CashMovementDetails.svelte';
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

test('«movimiento» in the address is ignored: the list opens, no redirect', async () => {
	const data = await route.load(eventFor('?desde=2026-10-01&movimiento=2') as never);
	expect(data).toHaveProperty('book');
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

test('the book is a flat table with a heading row and no day headings, each row a link to its movement', async () => {
	const html = await bookOf();
	expect(html).not.toMatch(/<h2/);
	const headings = [...html.matchAll(/<th[^>]*>([\s\S]*?)<\/th>/g)].map(([, heading]) =>
		heading.replace(/<[^>]+>/g, '').trim()
	);
	expect(headings).toEqual([
		'Fecha',
		'Concepto',
		'Descripción',
		'Recibo/Comprobante',
		'Etiquetas',
		'Monto',
		'ⓘ'
	]);
	expect(linkTexts(html, '/caja/2').some((text) => text.includes('Otro ingreso'))).toBe(true);
	expect(html).toContain('20 oct 2026');
	expect(html).toContain('Recibo 0001');
	expect(html).not.toMatch(/<th[^>]*>\s*(Método|Registró)/);
});

test('a description over 30 characters is cut with «…» and the ⓘ button opens the rest, closed at first', async () => {
	const html = await bookOf();
	expect(html).toContain('Compra de jabón y desinfectant…');
	expect(html).not.toContain('Compra de jabón y desinfectante');
	expect(html).toContain('Venta de sillas · Silvia Ruiz');
	expect(html).toMatch(/<button[^>]*aria-expanded="false"[^>]*aria-label="Más información"/);
	expect(html).not.toContain('Registró');
});

test('the ⓘ details show when it was registered, who, the method and the full description', () => {
	const html = withoutComments(
		render(Details, {
			props: {
				entry: {
					recordedAt: Date.UTC(2026, 9, 20, 15, 30) / 1000,
					recordedBy: 'manager',
					method: 'CASH'
				},
				description: 'Compra de jabón y desinfectante · Almacén Éxito Laureles'
			} as never
		}).body
	);
	expect(html).toMatch(/Registrado<\/dt>\s*<dd[^>]*>20 de octubre de 2026, /);
	expect(html).toMatch(/Registró<\/dt>\s*<dd[^>]*>manager</);
	expect(html).toMatch(/Método<\/dt>\s*<dd[^>]*>Efectivo</);
	expect(html).toContain('Compra de jabón y desinfectante · Almacén Éxito Laureles');
});

test('the totals stay above the table', async () => {
	const html = await bookOf();
	expect(html.indexOf('Entradas')).toBeGreaterThan(-1);
	expect(html.indexOf('Entradas')).toBeLessThan(html.indexOf('<table'));
});

async function loadBook(search: string): Promise<CashBook> {
	const data = (await route.load(eventFor(search) as never)) as unknown as { book: CashBook };
	return data.book;
}

async function idsOf(search: string): Promise<number[]> {
	const book = await loadBook(`?desde=2026-10-01&hasta=2026-10-31${search}`);
	return book.entries.map((entry) => entry.id);
}

test('the book opens newest first and sorts by date, concept, recibo and amount', async () => {
	await recordMovement(
		db,
		{
			direction: 'IN',
			description: 'Anticipo',
			payee: 'Ana',
			payment_method: 'CASH',
			amount: '$10.000',
			movement_date: '2026-10-18'
		},
		MANAGER
	);
	expect(await idsOf('')).toEqual([2, 1, 3]);
	expect(await idsOf('&orden=date&dir=asc')).toEqual([3, 1, 2]);
	expect(await idsOf('&orden=amount&dir=asc')).toEqual([1, 3, 2]);
	expect(await idsOf('&orden=amount&dir=desc')).toEqual([2, 3, 1]);
	expect(await idsOf('&orden=receipt&dir=asc')).toEqual([1, 2, 3]);
	expect(await idsOf('&orden=concept&dir=desc')).toEqual([3, 2, 1]);
	expect(await idsOf('&orden=nonsense&dir=asc')).toEqual([2, 1, 3]);
	const byDescription = await idsOf('&orden=description&dir=asc');
	expect(byDescription).toHaveLength(3);
});

test('a period with no movements keeps the form and the records; a book with none says so', async () => {
	const quiet = await bookOf('?desde=2001-01-01&hasta=2001-01-31');
	expect(quiet).toContain('Ningún movimiento coincide con estos filtros.');
	expect(quiet).toContain('<form');
	useTestEnvironment({ DB: createFixture().db });
	const empty = await bookOf();
	expect(empty).toContain('Aún no hay movimientos.');
	expect(empty).not.toContain('<form');
});

test('the sort holds across pages', async () => {
	for (let count = 0; count < PAGE_SIZE; count++) {
		await recordMovement(
			db,
			{
				direction: 'OUT',
				description: 'Compra de bolsas',
				payee: 'Almacén Éxito Laureles',
				payment_method: 'CASH',
				amount: '$1.000',
				movement_date: '2026-10-21'
			},
			MANAGER
		);
	}
	const search = '?desde=2026-10-01&hasta=2026-10-31&orden=amount&dir=asc';
	const first = await loadBook(search);
	const second = await loadBook(`${search}&pagina=2`);
	expect(first.entries).toHaveLength(PAGE_SIZE);
	expect(first.entries[0].id).toBe(1);
	expect(second.entries.at(-1)?.id).toBe(2);
	const html = await bookOf(search);
	expect(html).toMatch(
		/href="\?desde=2026-10-01&amp;hasta=2026-10-31&amp;orden=amount&amp;dir=asc&amp;pagina=2"/
	);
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
	const corrected =
		html.match(/<tr[^>]*>(?:(?!<\/tr>)[\s\S])*href="\/caja\/1"[\s\S]*?<\/tr>/)?.[0] ?? '';
	expect(corrected).toContain('Corregido');
	expect(html.match(/Corregido/g)).toHaveLength(2);
});
