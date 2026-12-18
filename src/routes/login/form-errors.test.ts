import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import { BANNER_FIRST, CHECK_FIELDS, FORM_IS_NOVALIDATE, withoutComments } from '#lib/test-html.ts';
import Page from './+page.svelte';

function bodyOf(form: unknown): string {
	return withoutComments(render(Page, { props: { form } as never }).body);
}

test('the login form is novalidate and a blank post outlines each empty field under the banner', () => {
	const body = bodyOf({
		username: '',
		invalid: false,
		message: CHECK_FIELDS,
		errors: { username: 'Escribe tu usuario', password: 'Escribe tu contraseña' }
	});
	expect(body).toMatch(FORM_IS_NOVALIDATE);
	expect(body).toMatch(BANNER_FIRST);
	expect(body).toContain('Escribe tu usuario</p>');
	expect(body).toContain('Escribe tu contraseña</p>');
	expect(body.match(/aria-invalid="true"/g)).toHaveLength(2);
});

test('wrong credentials show the banner alone, with both fields outlined', () => {
	const body = bodyOf({
		username: 'ana',
		invalid: true,
		message: 'Usuario o contraseña incorrectos',
		errors: {}
	});
	expect(body).toMatch(BANNER_FIRST);
	expect(body).toContain('Usuario o contraseña incorrectos');
	expect(body.match(/aria-invalid="true"/g)).toHaveLength(2);
});
