import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import type { Product } from '#lib/server/services/products.ts';
import ProductForm from './ProductForm.svelte';

const product: Product = {
	id: 7,
	name: 'Silla Tiffany',
	category: 'CHAIRS_TABLES',
	variantGroup: null,
	variantName: null,
	description: null,
	websiteUrl: null,
	replacementCost: null,
	rentalPrice: 8000,
	totalQuantity: 120,
	isActive: true
};

function renderForm(saved: Product | null): string {
	return render(ProductForm, { props: { product: saved, groups: [], form: null } }).body;
}

test('only a new product takes «Nota», its first nota', () => {
	const created = renderForm(null);
	expect(created).toContain('name="note"');
	expect(created).toContain('La ve todo el equipo, nunca el cliente.');
	expect(renderForm(product)).not.toContain('name="note"');
});

test('«Nuevo conteo para actualizar» opens that product on Conteos; a new product has no link', () => {
	expect(renderForm(product)).toContain('href="/inventario?producto=7"');
	expect(renderForm(null)).not.toContain('Nuevo conteo para actualizar');
});
