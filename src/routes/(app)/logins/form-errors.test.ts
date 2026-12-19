import type { Component } from 'svelte';
import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import { BANNER_FIRST, CHECK_FIELDS, FORM_IS_NOVALIDATE, withoutComments } from '#lib/test-html.ts';
import NewPage from './nuevo/+page.svelte';
import PasswordPage from './[id]/contrasena/+page.svelte';
import ReassignPage from './[id]/reasignar/+page.svelte';
import EditPage from './[id]/+page.svelte';

const login = { id: 4, username: 'bodega', isActive: true, roles: ['WAREHOUSE'], employee: null };
const employees = [{ id: 3, fullName: 'Ana Pérez' }];

function bodyOf(component: Component<never>, form: unknown, extra: object = {}): string {
	const data = { login, employees, ...extra };
	return withoutComments(render(component as never, { props: { data, form } as never }).body);
}

function controlOf(body: string, id: string): string {
	return new RegExp(`<(input|textarea|select)[^>]*id="${id}"[^>]*>`).exec(body)?.[0] ?? '';
}

const refusal = (errors: Record<string, string>) => ({
	message: CHECK_FIELDS,
	errors,
	values: { username: '', roles: [], employee_id: '' },
	roles: []
});

test('the new login form is novalidate, banner first, with each wrong control and the roles group outlined', () => {
	const body = bodyOf(
		NewPage,
		refusal({
			username: 'Escribe el usuario',
			roles: 'Escoge al menos un rol',
			password: 'La contraseña debe tener al menos 8 caracteres'
		})
	);
	expect(body).toMatch(FORM_IS_NOVALIDATE);
	expect(body).toMatch(BANNER_FIRST);
	expect(controlOf(body, 'username')).toContain('aria-invalid="true"');
	expect(controlOf(body, 'password')).toContain('aria-invalid="true"');
	expect(body).toMatch(/<fieldset[^>]*class="choice[^"]*choice--invalid/);
	expect(body).toContain('Escoge al menos un rol</p>');
});

test('the password form is novalidate with its banner first', () => {
	const body = bodyOf(
		PasswordPage,
		refusal({ password: 'La contraseña debe tener al menos 8 caracteres' })
	);
	expect(body).toMatch(FORM_IS_NOVALIDATE);
	expect(body).toMatch(BANNER_FIRST);
	expect(controlOf(body, 'password_input')).toContain('aria-invalid="true"');
});

test('the reassign form is novalidate with its banner first', () => {
	const body = bodyOf(
		ReassignPage,
		refusal({ password: 'La contraseña debe tener al menos 8 caracteres' })
	);
	expect(body).toMatch(FORM_IS_NOVALIDATE);
	expect(body).toMatch(BANNER_FIRST);
	expect(controlOf(body, 'password')).toContain('aria-invalid="true"');
});

test('the roles form is novalidate with its banner first and the group outlined', () => {
	const body = bodyOf(EditPage, refusal({ roles: 'Escoge al menos un rol' }));
	expect(body).toMatch(FORM_IS_NOVALIDATE);
	expect(body).toMatch(BANNER_FIRST);
	expect(body).toMatch(/<fieldset[^>]*class="choice[^"]*choice--invalid/);
});
