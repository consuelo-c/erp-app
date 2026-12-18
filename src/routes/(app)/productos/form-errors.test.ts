import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import { BANNER_FIRST, CHECK_FIELDS, FORM_IS_NOVALIDATE, withoutComments } from '#lib/test-html.ts';
import ProductForm from './ProductForm.svelte';

test('the product form is novalidate, banner first, outlining each wrong control', () => {
	const form = {
		message: CHECK_FIELDS,
		errors: { name: 'Escribe el nombre', category: 'Escoge la categoría' },
		values: {}
	};
	const body = withoutComments(
		render(ProductForm, { props: { product: null, groups: [], form } }).body
	);
	expect(body).toMatch(FORM_IS_NOVALIDATE);
	expect(body).toMatch(BANNER_FIRST);
	expect(body).toMatch(/<input[^>]*id="name"[^>]*aria-invalid="true"/);
	expect(body).toMatch(/<select[^>]*id="category"[^>]*aria-invalid="true"/);
	expect(body).toContain('Escoge la categoría</p>');
});
