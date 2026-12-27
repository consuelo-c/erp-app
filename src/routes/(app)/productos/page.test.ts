import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import type { ListedProduct } from '#lib/server/services/products.ts';
import { searchFormLayout, withoutComments } from '#lib/test-html.ts';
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
	const data = { products, filters: { search: '' }, canEdit };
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
