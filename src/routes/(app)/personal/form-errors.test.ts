import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import { BANNER_FIRST, CHECK_FIELDS, FORM_IS_NOVALIDATE, withoutComments } from '#lib/test-html.ts';
import EditPage from './[id]/+page.svelte';
import NewPage from './nuevo/+page.svelte';

const employee = {
	id: 5,
	contactId: 9,
	fullName: 'Ana Pérez',
	idNumber: '71234567',
	phone: '3104428890',
	whatsapp: null,
	monthlySalary: 1423500,
	position: 'Bodega',
	salaryBankAccount: null,
	isEmployed: true,
	employment: [{ start: '2026-01-05', end: null }],
	notes: [],
	login: null,
	allows: {
		openLogin: 'No tienes permiso para esta acción',
		deactivateLogin: 'No tienes permiso para esta acción'
	}
};

function controlOf(body: string, id: string): string {
	return new RegExp(`<(input|textarea|select)[^>]*id="${id}"[^>]*>`).exec(body)?.[0] ?? '';
}

test('the new employee form is novalidate, banner first, outlining each wrong control', () => {
	const form = {
		message: CHECK_FIELDS,
		errors: { full_name: 'Escribe el nombre', start: 'Escoge la fecha de ingreso' },
		values: {}
	};
	const body = withoutComments(
		render(NewPage, { props: { data: { today: '2026-12-04' }, form } as never }).body
	);
	expect(body).toMatch(FORM_IS_NOVALIDATE);
	expect(body).toMatch(BANNER_FIRST);
	expect(controlOf(body, 'full_name')).toContain('aria-invalid="true"');
	expect(controlOf(body, 'start')).toContain('aria-invalid="true"');
	expect(body).toContain('Escoge la fecha de ingreso</p>');
});

function editBody(form: unknown): string {
	const data = { employee, today: '2026-12-04' };
	return withoutComments(render(EditPage, { props: { data, form } as never }).body);
}

test('the edit form and the end-of-contract form are novalidate, each with its own banner', () => {
	const saveRefused = editBody({
		message: CHECK_FIELDS,
		errors: { position: 'Escribe el cargo' },
		values: {}
	});
	expect(saveRefused).toMatch(FORM_IS_NOVALIDATE);
	expect(saveRefused).toMatch(BANNER_FIRST);
	expect(controlOf(saveRefused, 'position')).toContain('aria-invalid="true"');
	expect(saveRefused.match(/data-form-banner/g)).toHaveLength(1);

	const endRefused = editBody({
		message: CHECK_FIELDS,
		errors: { end: 'Escoge la fecha de retiro' },
		values: {},
		from: 'end'
	});
	expect(endRefused).toMatch(/<form[^>]*id="end"[^>]*\snovalidate/);
	expect(endRefused).toMatch(
		/<form[^>]*id="end"[^>]*>\s*<div[^>]*data-form-banner[^>]*>\s*<div class="notice notice--error/
	);
	expect(controlOf(endRefused, 'end_date')).toContain('aria-invalid="true"');
	expect(endRefused.match(/data-form-banner/g)).toHaveLength(1);
});
