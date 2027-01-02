import { render } from 'svelte/server';
import { beforeEach, expect, test } from 'vitest';
import { createFixture, MANAGER } from '#lib/server/db/fixture.ts';
import { PAGE_SIZE } from '#lib/server/query.ts';
import { useTestEnvironment } from '#lib/server/test-workers.ts';
import type { ListedProduct, ProductList } from '#lib/server/services/products.ts';
import { linkTexts, searchFormLayout, withoutComments } from '#lib/test-html.ts';
import { load } from './+page.server';
import Page from './+page.svelte';

const product: ListedProduct = {
	id: 7,
	name: 'Silla Tiffany dorada',
	category: 'CHAIRS_TABLES',
	variantGroup: null,
	variantName: null,
	description: null,
	websiteUrl: 'https://consueloc.com/producto/silla-tiffany-dorada/',
	replacementCost: null,
	rentalPrice: 8000,
	totalQuantity: 120,
	isActive: false,
	hasNotes: false
};

function listOf(products: ListedProduct[], canEdit: boolean, hasRecords = true): string {
	const data = {
		products,
		hasRecords,
		total: products.length,
		pageCount: 1,
		filters: { search: '', page: 1 },
		canEdit
	};
	return withoutComments(render(Page, { props: { data } as never }).body);
}

const PAGE_URL = 'https://consueloc.com/producto/silla-tiffany-dorada/';

function columnsOf(body: string): string[] {
	return [...body.matchAll(/<th[^>]*>(?:<a[^>]*>)?([^<]+)/g)].map(([, text]) => text.trim());
}

test('the table reads Categoría | Producto | Etiquetas | Precio/día | Inventario | Abrir página', () => {
	expect(columnsOf(listOf([product], true))).toEqual([
		'Categoría',
		'Producto',
		'Etiquetas',
		'Precio/día',
		'Inventario',
		'Abrir página'
	]);
});

test('for every role a row opens the product, and the category is an icon with its label', () => {
	for (const canEdit of [true, false]) {
		const body = listOf([product], canEdit);
		expect(linkTexts(body, '/productos/7')).toContain('Silla Tiffany dorada');
		expect(body).toContain('/icons.svg#chair');
		expect(body).toMatch(/role="img" aria-label="Sillas y mesas"/);
	}
});

test('with no products at all the page says so and hides the filters; with filters that hide them all it keeps the form', () => {
	const none = listOf([], false, false);
	expect(none).toContain('Aún no hay productos.');
	expect(none).not.toContain('<form');
	const hidden = listOf([], false);
	expect(hidden).toContain('Ningún producto coincide con estos filtros.');
	expect(hidden).toContain('<form');
});

test('Categoría, Producto, Precio/día and Inventario sort', () => {
	const body = listOf([product], false);
	for (const column of ['category', 'name', 'price', 'stock']) {
		expect(body).toContain(`href="?orden=${column}&amp;dir=`);
	}
});

test('a product with a page gets «Abrir página» on its row and an icon button on its card', () => {
	const body = listOf([product], false);
	const [card, table] = body.split('<table');
	expect(linkTexts(table, PAGE_URL)).toEqual(['Abrir página']);
	expect(card).toMatch(new RegExp(`<a[^>]*href="${PAGE_URL}"[^>]*aria-label="Abrir página"`));
	expect(card).not.toContain('$8.000');
});

test('a product without a page has no link, and its card shows Precio/día on the right edge', () => {
	const body = listOf([{ ...product, websiteUrl: null }], true);
	const [card, table] = body.split('<table');
	expect(body).not.toContain(PAGE_URL);
	expect(card).toContain('$8.000');
	expect(table).not.toContain('Abrir página</a>');
});

test('«Inactivo» is a badge and «Tiene notas» a mark, both only when they apply', () => {
	const marked = listOf([{ ...product, hasNotes: true }], false);
	expect(marked).toContain('Inactivo</');
	expect(marked).toMatch(/role="img" aria-label="Tiene notas"/);
	const plain = listOf([{ ...product, isActive: true }], false);
	expect(plain).not.toContain('Inactivo</');
	expect(plain).not.toContain('Tiene notas');
});

test('one GET form: the labelled text and Categoría, «Buscar» last, no search as you type', () => {
	const data = {
		products: [product],
		hasRecords: true,
		filters: { search: 'silla' },
		canEdit: false
	};
	const html = withoutComments(render(Page, { props: { data } as never }).body);
	expect(html).toMatch(/<form class="search-form[^"]*" method="GET"/);
	expect(html.match(/<form/g)).toHaveLength(1);
	expect(searchFormLayout(html)).toEqual({
		rows: [['Nombre o variante', 'Categoría', 'Estado']],
		endsWithSubmit: true
	});
	expect(html).toMatch(/name="texto"[^>]*value="silla"/);
	expect(html).not.toMatch(/class="search"/);
});

test('«Nuevo producto» sits in the header for editors, never at the bottom; nobody else sees it', () => {
	const editor = listOf([product], true);
	expect(editor).toMatch(/class="list-action[^"]*" href="\/productos\/nuevo"/);
	expect(editor).not.toContain('screen__action');
	expect(listOf([product], false)).not.toContain('Nuevo producto');
});

const cookies = { get: () => undefined, set: () => {}, delete: () => {} };

async function pageOf(search: string): Promise<{ data: ProductList; html: string }> {
	const event = {
		cookies,
		locals: { user: MANAGER },
		url: new URL(`http://localhost/productos${search}`)
	};
	const data = (await load(event as never)) as unknown as ProductList;
	const html = withoutComments(render(Page, { props: { data } as never }).body);
	return { data, html };
}

const TOTAL = PAGE_SIZE + 5;

beforeEach(async () => {
	const fixture = createFixture();
	useTestEnvironment({ DB: fixture.db });
	for (let index = 0; index < TOTAL; index++) {
		const name = `Silla ${String(index).padStart(3, '0')}`;
		await fixture.product({ name, category: index < 10 ? 'LINENS' : 'CHAIRS_TABLES' });
	}
});

test('page 1 has a full page, page 2 the rest, and the count line gives the total', async () => {
	const first = await pageOf('');
	expect(first.data.products).toHaveLength(PAGE_SIZE);
	expect(first.html).toContain(`${TOTAL} productos · página 1 de 2`);
	const second = await pageOf('?pagina=2');
	expect(second.data.products).toHaveLength(5);
	expect(second.html).toContain(`${TOTAL} productos · página 2 de 2`);
});

test('a search and a Categoría match a product on any page', async () => {
	expect((await pageOf('?texto=silla 054')).data.products).toHaveLength(1);
	const linens = await pageOf('?categoria=LINENS');
	expect(linens.data.products).toHaveLength(10);
	expect(linens.html).toContain('10 productos');
	expect(linens.html).not.toContain('página 1');
});

test('Estado starts on Activos; Inactivos and Todos show the other products', async () => {
	const fixture = createFixture();
	useTestEnvironment({ DB: fixture.db });
	await fixture.product({ name: 'Activa única' });
	await fixture.product({ name: 'Retirada única', active: 'off' });
	const names = async (search: string) =>
		(await pageOf(search)).data.products.map(({ name }) => name);
	expect(await names('')).toEqual(['Activa única']);
	expect((await pageOf('')).data.filters.status).toBe('activos');
	expect(await names('?estado=inactivos')).toEqual(['Retirada única']);
	expect(await names('?estado=todos')).toEqual(['Activa única', 'Retirada única']);
	expect(await names('?estado=cualquiera')).toEqual(['Activa única']);
	expect((await pageOf('?estado=inactivos')).html).toMatch(/<option value="inactivos" selected/);
});

test('products come in name order A–Z, and the headings sort by price and inventory', async () => {
	const fixture = createFixture();
	useTestEnvironment({ DB: fixture.db });
	await fixture.product({ name: 'Zeta', rental_price: '1.000', total_quantity: '5' });
	await fixture.product({
		name: 'Alfa',
		category: 'DECOR',
		rental_price: '3.000',
		total_quantity: '9'
	});
	await fixture.product({ name: 'Beta', rental_price: '2.000', total_quantity: '1' });
	const names = async (search: string) =>
		(await pageOf(search)).data.products.map(({ name }) => name);
	expect(await names('')).toEqual(['Alfa', 'Beta', 'Zeta']);
	expect(await names('?orden=price&dir=desc')).toEqual(['Alfa', 'Beta', 'Zeta']);
	expect(await names('?orden=stock&dir=asc')).toEqual(['Beta', 'Zeta', 'Alfa']);
	expect(await names('?orden=name&dir=desc')).toEqual(['Zeta', 'Beta', 'Alfa']);
});

test('no product at all shows «Aún no hay productos.» with no filter form', async () => {
	const fixture = createFixture();
	useTestEnvironment({ DB: fixture.db });
	const { html } = await pageOf('');
	expect(html).toContain('Aún no hay productos.');
	expect(html).not.toContain('<form');
});

test('filters that leave nothing show «Ningún producto coincide con estos filtros.»', async () => {
	const { html } = await pageOf('?estado=inactivos');
	expect(html).toContain('Ningún producto coincide con estos filtros.');
	expect(html).toContain('<form');
});
