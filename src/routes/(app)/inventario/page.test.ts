import { isHttpError, isRedirect } from '@sveltejs/kit';
import { render } from 'svelte/server';
import { beforeEach, expect, test } from 'vitest';
import type { Actor } from '#lib/server/actor.ts';
import { ADMIN, createFixture, DRIVER, MANAGER, SALES, WAREHOUSE } from '#lib/server/db/fixture.ts';
import { useTestEnvironment } from '#lib/server/test-workers.ts';
import { searchFormLayout, withoutComments } from '#lib/test-html.ts';
import type { listCountSheet } from '#lib/server/services/inventory.ts';
import { load } from './+page.server';
import Page from './+page.svelte';

let fixture: ReturnType<typeof createFixture>;
let chair: number;
let tablecloth: number;
let glass: number;

beforeEach(async () => {
	fixture = createFixture();
	useTestEnvironment({ DB: fixture.db });
	chair = await fixture.product({ name: 'Silla Tiffany dorada', total_quantity: '800' });
	tablecloth = await fixture.product({
		name: 'Mantel blanco',
		category: 'LINENS',
		total_quantity: '120'
	});
	glass = await fixture.product({ name: 'Copa de vino', category: 'GLASSWARE' });
});

const cookies = { get: () => undefined, set: () => {}, delete: () => {} };

function eventFor(search: string, user: Actor | null, saved?: string) {
	return {
		cookies: { ...cookies, get: () => saved },
		locals: { user },
		url: new URL(`http://localhost/inventario${search}`)
	};
}

type Loaded = Awaited<ReturnType<typeof listCountSheet>>;

function loaded(search: string, user: Actor | null): Promise<Loaded> {
	return load(eventFor(search, user) as never) as Promise<Loaded>;
}

async function sheetOf(search = '', user: Actor = WAREHOUSE): Promise<string> {
	const data = await loaded(search, user);
	return withoutComments(render(Page, { props: { data } as never }).body);
}

test('every role opens the sheet: warehouse, driver, sales, manager and admin', async () => {
	for (const actor of [WAREHOUSE, DRIVER, SALES, MANAGER, ADMIN]) {
		const data = await loaded('', actor);
		expect(data.products).toHaveLength(3);
	}
});

test('a visitor with no login gets a 401', async () => {
	const error = await loaded('', null).catch((caught: unknown) => caught);
	expect(isHttpError(error, 401)).toBe(true);
});

test('the sheet has the five columns and no header action', async () => {
	const html = await sheetOf();
	expect(html).toMatch(/Producto[\s\S]*Cantidad[\s\S]*Contó[\s\S]*Contado[\s\S]*Notas/);
	expect(html).not.toContain('list-action');
	expect(html).toContain('<h1');
	expect(html).toContain('Conteos');
});

test('a product never counted shows a dash in every column', async () => {
	const html = await sheetOf('?texto=silla');
	expect(html.match(/—/g)).toHaveLength(4);
	expect(html).not.toContain('Conteo pendiente');
	expect(html).not.toContain('Conteo rechazado');
});

test('an approved count fills the columns with the counter, the date and the note', async () => {
	await fixture.count(chair, { quantity: 790, note: 'Dos con el asiento flojo' });
	const html = await sheetOf('?texto=silla');
	expect(html).toContain('>790<');
	expect(html).toContain('>warehouse<');
	expect(html).toMatch(/\d+ de \w+ de \d{4}/);
	expect(html).toContain('Dos con el asiento flojo');
	expect(html).not.toContain('—');
});

test('a pending count warns under the name and leaves the approved figures in place', async () => {
	await fixture.count(chair, { quantity: 790 });
	await fixture.count(chair, { quantity: 118, status: 'PENDING', actor: DRIVER });
	const html = await sheetOf('?texto=silla');
	expect(html).toMatch(/⚠ Conteo pendiente: 118 por\s+driver/);
	expect(html).toContain('>790<');
});

test('a rejected latest count shows the tag under the name', async () => {
	await fixture.count(tablecloth, { quantity: 90, status: 'REJECTED' });
	const html = await sheetOf('?texto=mantel');
	expect(html).toContain('✕ Conteo rechazado');
});

test('a row knows what a tap opens: none for someone else’s pending count, so it is inert', async () => {
	await fixture.count(chair, { quantity: 790, status: 'PENDING', actor: DRIVER });
	const others = await sheetOf('?texto=silla', WAREHOUSE);
	expect(others).not.toContain('data-tap');
	expect(others).not.toContain('row--tap');
	expect(await sheetOf('?texto=silla', DRIVER)).toContain('data-tap="edit"');
	expect(await sheetOf('?texto=silla', MANAGER)).toContain('data-tap="review"');
	expect(await sheetOf('?texto=mantel', WAREHOUSE)).toContain('data-tap="count"');
});

test('rows are ordered by category, then name, as in the catalogue', async () => {
	const html = await sheetOf();
	const at = (name: string) => html.indexOf(name);
	expect(at('Silla Tiffany dorada')).toBeLessThan(at('Mantel blanco'));
	expect(at('Mantel blanco')).toBeLessThan(at('Copa de vino'));
});

test('one GET form with the labelled text and Categoría, as /productos', async () => {
	const html = await sheetOf('?texto=silla&categoria=CHAIRS_TABLES');
	expect(html.match(/<form/g)).toHaveLength(1);
	expect(searchFormLayout(html)).toEqual({
		rows: [['Nombre o variante', 'Categoría']],
		endsWithSubmit: true
	});
	expect(html).toMatch(/name="texto"[^>]*value="silla"/);
	expect(html).toMatch(/<option value="">Todas<\/option>/);
});

test('a search or category filters the rows', async () => {
	expect(await sheetOf('?categoria=LINENS')).not.toContain('Silla Tiffany dorada');
	expect(await sheetOf('?texto=copa')).toContain('Copa de vino');
	expect(await sheetOf('?texto=copa')).not.toContain('Mantel blanco');
});

test('no match offers «Ver todos»', async () => {
	const html = await sheetOf('?texto=zzz');
	expect(html).toContain('Nada coincide con «zzz»');
	expect(html).toMatch(/href="\/inventario\?limpiar"/);
	expect(html).toContain('Ver todos');
});

test('with no active product, the sheet is empty', async () => {
	for (const id of [chair, tablecloth, glass]) {
		await fixture.editProduct(id, { active: 'off' });
	}
	const html = await sheetOf();
	expect(html).toContain('Aún no hay productos');
	expect(html).not.toContain('<table');
});

test('the filters are remembered: a saved search comes back as a redirect', async () => {
	const error = await (
		load(eventFor('', WAREHOUSE, 'texto=silla') as never) as Promise<Loaded>
	).catch((caught: unknown) => caught);
	expect(isRedirect(error)).toBe(true);
	expect((error as { location: string }).location).toBe('/inventario?texto=silla');
});
