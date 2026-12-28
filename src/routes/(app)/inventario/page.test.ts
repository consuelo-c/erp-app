import { isHttpError, isRedirect, type ActionFailure } from '@sveltejs/kit';
import { render } from 'svelte/server';
import { beforeEach, expect, test } from 'vitest';
import type { Actor } from '#lib/server/actor.ts';
import { ADMIN, createFixture, DRIVER, MANAGER, SALES, WAREHOUSE } from '#lib/server/db/fixture.ts';
import { PAGE_SIZE } from '#lib/server/query.ts';
import { useTestEnvironment } from '#lib/server/test-workers.ts';
import { searchFormLayout, withoutComments } from '#lib/test-html.ts';
import type { CountSheetProduct, listCountSheet } from '#lib/server/services/inventory.ts';
import { GET } from './[id]/+server';
import { actions, load } from './+page.server';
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

type Loaded = Awaited<ReturnType<typeof listCountSheet>> & {
	openProduct: CountSheetProduct | null;
};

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

test('the sheet has the six columns and no header action', async () => {
	const html = await sheetOf();
	expect(html).toMatch(
		/Producto[\s\S]*En sistema[\s\S]*Cantidad[\s\S]*Contó[\s\S]*Contado[\s\S]*Notas/
	);
	expect(html).not.toContain('list-action');
	expect(html).toContain('<h1');
	expect(html).toContain('Conteos');
});

test('a product never counted shows a dash in every column', async () => {
	const html = await sheetOf('?texto=silla');
	expect(html.match(/—/g)).toHaveLength(4);
	expect(html).toContain('>800<');
	expect(html).not.toContain('Conteo pendiente');
	expect(html).not.toContain('Conteo rechazado');
});

test('an approved count fills the columns with the counter, the date and the note', async () => {
	await fixture.count(chair, { quantity: 790, note: 'Dos con el asiento flojo' });
	const html = await sheetOf('?texto=silla');
	expect(html).toContain('>790<');
	expect(html).toContain('>warehouse<');
	expect(html).toMatch(/\d+ \w+ \d{4}/);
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

test('a pending count puts its product first; the rest keep catalogue order', async () => {
	await fixture.count(glass, { quantity: 5, status: 'PENDING', actor: DRIVER });
	const html = await sheetOf('', MANAGER);
	const at = (name: string) => html.indexOf(name);
	expect(at('Copa de vino')).toBeLessThan(at('Silla Tiffany dorada'));
	expect(at('Silla Tiffany dorada')).toBeLessThan(at('Mantel blanco'));
});

test('two pending products stay in catalogue order among themselves', async () => {
	await fixture.count(glass, { quantity: 5, status: 'PENDING', actor: DRIVER });
	await fixture.count(tablecloth, { quantity: 5, status: 'PENDING', actor: DRIVER });
	const html = await sheetOf('', WAREHOUSE);
	const at = (name: string) => html.indexOf(name);
	expect(at('Mantel blanco')).toBeLessThan(at('Copa de vino'));
	expect(at('Copa de vino')).toBeLessThan(at('Silla Tiffany dorada'));
});

test('a search keeps pending products first within the results', async () => {
	const second = await fixture.product({ name: 'Silla Zeta', total_quantity: '10' });
	await fixture.count(second, { quantity: 5, status: 'PENDING', actor: DRIVER });
	const html = await sheetOf('?texto=silla', MANAGER);
	expect(html.indexOf('Silla Zeta')).toBeLessThan(html.indexOf('Silla Tiffany dorada'));
});

test('a category filter keeps pending products first within the category', async () => {
	const second = await fixture.product({ name: 'Silla Zeta', total_quantity: '10' });
	await fixture.count(second, { quantity: 5, status: 'PENDING', actor: DRIVER });
	await fixture.count(glass, { quantity: 5, status: 'PENDING', actor: DRIVER });
	const html = await sheetOf('?categoria=CHAIRS_TABLES', MANAGER);
	expect(html.indexOf('Silla Zeta')).toBeLessThan(html.indexOf('Silla Tiffany dorada'));
	expect(html).not.toContain('Copa de vino');
});

test('a warehouse worker’s own pending count is among the first rows', async () => {
	await fixture.count(glass, { quantity: 5, status: 'PENDING', actor: WAREHOUSE });
	const html = await sheetOf('', WAREHOUSE);
	expect(html.indexOf('Copa de vino')).toBeLessThan(html.indexOf('Silla Tiffany dorada'));
	expect(html).toContain('data-tap="edit"');
});

test('approving a count returns its product to the catalogue place and the next pending goes first', async () => {
	await fixture.count(glass, { quantity: 5, status: 'PENDING', actor: DRIVER });
	await fixture.count(tablecloth, { quantity: 7, status: 'PENDING', actor: DRIVER });
	const id = String(await pendingId(glass));
	await actions.approve(post(MANAGER, { id, productId: String(glass) }) as never);
	const html = await sheetOf('', MANAGER);
	const at = (name: string) => html.indexOf(name);
	expect(at('Mantel blanco')).toBeLessThan(at('Silla Tiffany dorada'));
	expect(at('Silla Tiffany dorada')).toBeLessThan(at('Copa de vino'));
});

test('rejecting a count returns its product to the catalogue place with the rejected tag and the next pending goes first', async () => {
	await fixture.count(glass, { quantity: 5, status: 'PENDING', actor: DRIVER });
	await fixture.count(tablecloth, { quantity: 7, status: 'PENDING', actor: DRIVER });
	const id = String(await pendingId(glass));
	await actions.reject(post(MANAGER, { id, productId: String(glass), note: 'Mal' }) as never);
	const html = await sheetOf('', MANAGER);
	const at = (name: string) => html.indexOf(name);
	expect(at('Mantel blanco')).toBeLessThan(at('Silla Tiffany dorada'));
	expect(at('Silla Tiffany dorada')).toBeLessThan(at('Copa de vino'));
	expect(html).toContain('✕ Conteo rechazado');
});

test('the count line under the table is the same with pending counts first', async () => {
	const before = await sheetOf('', MANAGER);
	await fixture.count(glass, { quantity: 5, status: 'PENDING', actor: DRIVER });
	const after = await sheetOf('', MANAGER);
	expect(before).toMatch(/3\s+productos/);
	expect(after).toMatch(/3\s+productos/);
});

test('a rejected count returns to its catalogue place', async () => {
	await fixture.count(glass, { quantity: 5, status: 'REJECTED' });
	const html = await sheetOf('', MANAGER);
	expect(html.indexOf('Silla Tiffany dorada')).toBeLessThan(html.indexOf('Copa de vino'));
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

test('no match shows only the message', async () => {
	const html = await sheetOf('?texto=zzz');
	expect(html).toContain('Nada coincide con «zzz»');
	expect(html).not.toContain('Ver todos');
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

test('?producto opens the review popup for a reviewer when the product has a pending count', async () => {
	await fixture.count(chair, { quantity: 118, status: 'PENDING', actor: DRIVER });
	const html = await sheetOf(`?producto=${chair}`, MANAGER);
	expect(html).toContain('Revisar conteo');
});

test('?producto opens the Contar popup when the product has no pending count', async () => {
	const html = await sheetOf(`?producto=${tablecloth}`, WAREHOUSE);
	expect(html).toContain('Contar</');
	expect(html).not.toContain('Revisar conteo');
});

test('?producto opens no popup when the user cannot review someone else’s pending count', async () => {
	await fixture.count(chair, { quantity: 118, status: 'PENDING', actor: DRIVER });
	const html = await sheetOf(`?producto=${chair}`, WAREHOUSE);
	expect(html).not.toContain('Revisar conteo');
	expect(html).not.toContain('Contar</');
});

test('?producto for a missing or inactive product renders the sheet with no popup', async () => {
	await fixture.editProduct(glass, { active: 'off' });
	for (const id of [String(glass), '9999', 'abc']) {
		const html = await sheetOf(`?producto=${id}`, WAREHOUSE);
		expect(html).toContain('Silla Tiffany dorada');
		expect(html).not.toContain('Contar</');
	}
});

test('?producto opens the popup even when the filters hide the product', async () => {
	const html = await sheetOf(`?texto=mantel&producto=${chair}`, WAREHOUSE);
	expect(html).toContain('Contar</');
	expect(html).not.toContain('>Silla Tiffany dorada<');
});

test('producto is never saved in the filters cookie', async () => {
	const set: string[] = [];
	const event = eventFor(`?texto=silla&producto=${chair}`, WAREHOUSE);
	const cookies = { ...event.cookies, set: (_name: string, value: string) => void set.push(value) };
	await load({ ...event, cookies } as never);
	expect(set).toEqual(['texto=silla']);
});

test('a plain ?producto with a saved filter redirects to the saved filters, keeping producto', async () => {
	const error = await (
		load(eventFor(`?producto=${chair}`, WAREHOUSE, 'texto=silla') as never) as Promise<Loaded>
	).catch((caught: unknown) => caught);
	expect(isRedirect(error)).toBe(true);
	expect((error as { location: string }).location).toBe(
		`/inventario?texto=silla&producto=${chair}`
	);
});

test('after the redirect, the saved filters stay and the product to open is still returned', async () => {
	const redirected = await (
		load(eventFor(`?producto=${chair}`, WAREHOUSE, 'texto=silla') as never) as Promise<Loaded>
	).catch((caught: unknown) => caught);
	const location = (redirected as { location: string }).location;
	const search = location.slice('/inventario'.length);
	const data = await (load(eventFor(search, WAREHOUSE, 'texto=silla') as never) as Promise<Loaded>);
	expect(data.filters.search).toBe('silla');
	expect(data.openProduct?.id).toBe(chair);
});

function post(user: Actor | null, fields: Record<string, string>) {
	return {
		locals: { user },
		request: { formData: async () => new URLSearchParams(fields) }
	};
}

test('the popup endpoint returns the product’s read as JSON', async () => {
	await fixture.count(chair, { quantity: 790 });
	const response = await GET({
		locals: { user: WAREHOUSE },
		params: { id: String(chair) }
	} as never);
	expect(response.status).toBe(200);
	expect(await response.json()).toMatchObject({
		id: chair,
		name: 'Silla Tiffany dorada',
		stock: 790,
		approved: { quantity: 790 },
		allows: { count: null }
	});
});

test('the popup endpoint is a 404 for a missing or inactive product and a 401 without a login', async () => {
	await fixture.editProduct(glass, { active: 'off' });
	for (const id of [String(glass), '9999', 'abc', '1.5', '0', '-3', '']) {
		const caught = await thrown(() =>
			GET({ locals: { user: WAREHOUSE }, params: { id } } as never)
		);
		expect(isHttpError(caught, 404)).toBe(true);
	}
	const visitor = await thrown(() =>
		GET({
			locals: { user: null },
			params: { id: String(chair) }
		} as never)
	);
	expect(isHttpError(visitor, 401)).toBe(true);
});

test('the send action saves a count and answers with the product it touched', async () => {
	const result = await actions.send(
		post(DRIVER, { productId: String(chair), quantity: '790' }) as never
	);
	expect(result).toEqual({ saved: chair });
	expect(
		(await loaded('', WAREHOUSE)).products.find((row) => row.id === chair)?.pending
	).toMatchObject({
		quantity: 790,
		counter: 'driver'
	});
});

test('the send action maps a refusal to fail(400)', async () => {
	const result = (await actions.send(
		post(WAREHOUSE, { productId: String(chair), quantity: '' }) as never
	)) as ActionFailure<{ errors: object }>;
	expect(result.status).toBe(400);
	expect(result.data.errors).toHaveProperty('quantity');
	await fixture.count(chair, { quantity: 5, status: 'PENDING' });
	const second = (await actions.send(
		post(DRIVER, { productId: String(chair), quantity: '6' }) as never
	)) as ActionFailure<{ message: string }>;
	expect(second.status).toBe(400);
	expect(second.data.message).toBe('Este producto ya tiene un conteo pendiente');
});

test('the edit action fixes one’s own count and refuses someone else’s with fail(400)', async () => {
	await actions.send(post(WAREHOUSE, { productId: String(chair), quantity: '790' }) as never);
	const { products } = await loaded('', WAREHOUSE);
	const id = String(await pendingId(chair));
	expect(products.find((row) => row.id === chair)?.tap).toBe('edit');
	expect(
		await actions.edit(
			post(WAREHOUSE, {
				id,
				productId: String(chair),
				quantity: '795',
				note: 'Recontadas'
			}) as never
		)
	).toEqual({ saved: chair });
	const refused = (await actions.edit(
		post(DRIVER, { id, productId: String(chair), quantity: '5' }) as never
	)) as ActionFailure<{ message: string }>;
	expect(refused.status).toBe(400);
	expect(refused.data.message).toBe('Solo quien contó puede editar este conteo');
});

test('the approve and reject actions review a count and answer with its product', async () => {
	await actions.send(post(WAREHOUSE, { productId: String(chair), quantity: '790' }) as never);
	const id = String(await pendingId(chair));
	expect(await actions.approve(post(MANAGER, { id, productId: String(chair) }) as never)).toEqual({
		saved: chair
	});
	expect(
		(await loaded('', WAREHOUSE)).products.find((row) => row.id === chair)?.approved
	).toMatchObject({ quantity: 790 });
	await actions.send(post(WAREHOUSE, { productId: String(chair), quantity: '5' }) as never);
	const next = String(await pendingId(chair));
	expect(
		await actions.reject(post(ADMIN, { id: next, productId: String(chair), note: 'Mal' }) as never)
	).toEqual({ saved: chair });
	expect((await loaded('', WAREHOUSE)).products.find((row) => row.id === chair)?.isRejected).toBe(
		true
	);
});

test('the approve and reject actions map a refusal to fail(400)', async () => {
	await actions.send(post(WAREHOUSE, { productId: String(chair), quantity: '790' }) as never);
	const id = String(await pendingId(chair));
	await actions.approve(post(MANAGER, { id, productId: String(chair) }) as never);
	for (const action of [actions.approve, actions.reject]) {
		const result = (await action(
			post(MANAGER, { id, productId: String(chair) }) as never
		)) as ActionFailure<{ message: string }>;
		expect(result.status).toBe(400);
		expect(result.data.message).toBe('Este conteo ya fue revisado');
	}
});

test('the review actions are a 403 without inventoryReview and a 401 without a login', async () => {
	for (const action of [actions.approve, actions.reject]) {
		expect(
			isHttpError(await thrown(() => action(post(WAREHOUSE, { id: '1' }) as never)), 403)
		).toBe(true);
		expect(isHttpError(await thrown(() => action(post(null, { id: '1' }) as never)), 401)).toBe(
			true
		);
	}
});

test('the actions are a 401 without a login', async () => {
	for (const action of [actions.send, actions.edit]) {
		const caught = await thrown(() =>
			action(post(null, { productId: String(chair), quantity: '1' }) as never)
		);
		expect(isHttpError(caught, 401)).toBe(true);
	}
});

function pendingId(productId: number): number {
	const row = fixture.database
		.prepare("select id from product_counts where product_id = ? and status = 'PENDING'")
		.get(productId);
	return Number(row?.id);
}

async function thrown(run: () => unknown): Promise<unknown> {
	try {
		await run();
	} catch (error) {
		return error;
	}
	return undefined;
}

async function fillSheet(extra = 5) {
	for (let index = 0; index < PAGE_SIZE + extra; index++) {
		await fixture.product({ name: `Zeta ${String(index).padStart(3, '0')}`, category: 'LINENS' });
	}
}

test('50 products a page, the count line gives the total and the page of pages', async () => {
	await fillSheet();
	const total = PAGE_SIZE + 5 + 3;
	const first = await loaded('', WAREHOUSE);
	expect(first.products).toHaveLength(PAGE_SIZE);
	expect(await sheetOf('')).toContain(`${total} productos · página 1 de 2`);
	expect((await loaded('?pagina=2', WAREHOUSE)).products).toHaveLength(total - PAGE_SIZE);
	expect(await sheetOf('?pagina=2')).toContain(`${total} productos · página 2 de 2`);
});

test('a search and a Categoría match a product on any page', async () => {
	await fillSheet();
	expect((await loaded('?texto=zeta 054', WAREHOUSE)).products).toHaveLength(1);
	const linens = await loaded('?categoria=LINENS', WAREHOUSE);
	expect(linens.total).toBe(PAGE_SIZE + 5 + 1);
	expect(linens.pageCount).toBe(2);
});

test('a pending count on the product that sorts last shows on page 1', async () => {
	await fillSheet();
	const last = await fixture.product({ name: 'Zzz último', category: 'LINENS' });
	await fixture.count(last, { quantity: 5, status: 'PENDING', actor: DRIVER });
	const first = await loaded('', MANAGER);
	expect(first.products[0].id).toBe(last);
	expect((await loaded('?pagina=2', MANAGER)).products.map(({ id }) => id)).not.toContain(last);
});

test('?producto= opens a product from page 2', async () => {
	await fillSheet();
	const onSecond = (await loaded('?pagina=2', WAREHOUSE)).products[0];
	const data = await loaded(`?pagina=2&producto=${onSecond.id}`, WAREHOUSE);
	expect(data.openProduct?.id).toBe(onSecond.id);
	const fromFirst = await loaded(`?producto=${onSecond.id}`, WAREHOUSE);
	expect(fromFirst.openProduct?.id).toBe(onSecond.id);
});
