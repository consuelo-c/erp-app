import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import { BANNER_FIRST, CHECK_FIELDS, FORM_IS_NOVALIDATE, withoutComments } from '#lib/test-html.ts';
import ContactForm from './ContactForm.svelte';

test('the contact form is novalidate, banner first, outlining each wrong control', () => {
	const form = {
		message: CHECK_FIELDS,
		errors: {
			full_name: 'Escribe el nombre',
			email: 'Revisa el correo: le falta la @ o el dominio'
		},
		values: {}
	};
	const body = withoutComments(
		render(ContactForm, {
			props: { contact: null, canEditLockedFields: true, labels: [], form }
		}).body
	);
	expect(body).toMatch(FORM_IS_NOVALIDATE);
	expect(body).toMatch(BANNER_FIRST);
	expect(body).toMatch(/<input[^>]*id="full_name"[^>]*aria-invalid="true"/);
	expect(body).toMatch(/<input[^>]*id="email"[^>]*aria-invalid="true"/);
});
