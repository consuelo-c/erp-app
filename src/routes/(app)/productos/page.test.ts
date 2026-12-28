import { render } from 'svelte/server';
import { beforeEach, expect, test } from 'vitest';
import { createFixture, MANAGER } from '#lib/server/db/fixture.ts';
import { PAGE_SIZE } from '#lib/server/query.ts';
import { useTestEnvironment } from '#lib/server/test-workers.ts';
import type { ListedProduct, ProductList } from '#lib/server/services/products.ts';
import { searchFormLayout, withoutComments } from '#lib/test-html.ts';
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

function listOf(products: ListedProduct[], canEdit: boolean): string {
	const data = {
		products,
		total: products.length,
		pageCount: 1,
		filters: { search: '', page: 1 },
		canEdit
	};
	return withoutComments(render(Page, { props: { data } as never }).body);
}

const PAGE_LINK =
	/<a target="_blank" rel="noopener" href="https:\/\/consueloc\.com\/producto\/silla-tiffany-dorada\/" class="icon-btn[^"]*" aria-label="Abrir página" title="Abrir página">/;

test('a product with a page gets the external-link icon after its name, for every role', () => {
	for (const canEdit of [true, false]) {
		const body = listOf([product], canEdit);
		expect(body).toMatch(PAGE_LINK);
		expect(body).toContain('/icons.svg#external-link');
		const [name, link, badge] = [
			body.indexOf('Silla Tiffany dorada<'),
			body.search(PAGE_LINK),
			body.indexOf('Inactivo</')
		];
		expect(name < link && link < badge).toBe(true);
	}
});

test('for ADMIN and MANAGER the icon sits above the row link, so it opens only the page', () => {
	const body = listOf([product], true);
	expect(body).toMatch(/class="table__link[^"]*" href="\/productos\/7"/);
	expect(body).toMatch(/<span class="page-link[^"]*">\s*<a target="_blank"/);
});

test('a product without a page gets no icon', () => {
	expect(listOf([{ ...product, websiteUrl: null }], true)).not.toContain('external-link');
});

test('no row renders the info icon or «Inventario actualizado el»', () => {
	for (const canEdit of [true, false]) {
		const body = listOf([product], canEdit);
		expect(body).not.toContain('/icons.svg#info');
		expect(body).not.toContain('Inventario actualizado el');
	}
});

test('each row keeps its category as screen-reader text', () => {
	expect(listOf([product], false)).toMatch(/visually-hidden[^>]*>Sillas y mesas</);
});

test('«Tiene notas» marks only a product with a nota', () => {
	expect(listOf([{ ...product, hasNotes: true }], false)).toMatch(
		/role="img" aria-label="Tiene notas"/
	);
	expect(listOf([product], false)).not.toContain('Tiene notas');
});

test('one GET form: the labelled text and Categoría, «Buscar» last, no search as you type', () => {
	const data = { products: [product], filters: { search: 'silla' }, canEdit: false };
	const html = withoutComments(render(Page, { props: { data } as never }).body);
	expect(html).toMatch(/<form class="search-form[^"]*" method="GET"/);
	expect(html.match(/<form/g)).toHaveLength(1);
	expect(searchFormLayout(html)).toEqual({
		rows: [['Nombre o variante', 'Categoría']],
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
	expect(linens.html).not.toContain('página');
});
