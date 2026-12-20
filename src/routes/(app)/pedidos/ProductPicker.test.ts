import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import type { CatalogProduct } from '#lib/server/services/products.ts';
import ProductPicker from './ProductPicker.svelte';

const silla = {
	id: 1,
	name: 'Silla Tiffany',
	variantGroup: '',
	variantName: '',
	rentalPrice: 4500,
	totalQuantity: 100
} as CatalogProduct;

const props = {
	products: [silla],
	availabilityText: () => 'Disponible hoy: 80',
	onpick: () => {}
};

test('the full picker shows price, availability and «Otro producto»', () => {
	const { body } = render(ProductPicker, { props: { ...props, query: 'silla' } });
	expect(body).toContain('Silla Tiffany');
	expect(body).toContain('Disponible hoy: 80');
	expect(body).toContain('result__price');
	expect(render(ProductPicker, { props: { ...props, query: 'otro' } }).body).toContain(
		'Se vende: nombre y precio a mano'
	);
});

test('the names-only picker shows product names and nothing else', () => {
	const names = { ...props, namesOnly: true };
	const { body } = render(ProductPicker, { props: { ...names, query: 'silla' } });
	expect(body).toContain('Silla Tiffany');
	expect(body).not.toContain('Disponible hoy');
	expect(body).not.toContain('result__price');
	expect(render(ProductPicker, { props: { ...names, query: 'otro' } }).body).not.toContain(
		'Se vende'
	);
});
