import type { Component } from 'svelte';
import { render } from 'svelte/server';
import { beforeEach, expect, test, vi } from 'vitest';
import { ADMIN, createFixture } from '#lib/server/db/fixture.ts';
import { useTestEnvironment } from '#lib/server/test-workers.ts';
import { BANNER_FIRST, CHECK_FIELDS, FORM_IS_NOVALIDATE, withoutComments } from '#lib/test-html.ts';
import { load as loadBreB } from './bre-b/+page.server';
import BreBPage from './bre-b/+page.svelte';
import { load as loadHelp } from './ayuda/+page.server';
import HelpPage from './ayuda/+page.svelte';
import { load as loadHolidays } from './festivos/+page.server';
import HolidaysPage from './festivos/+page.svelte';
import { load as loadSettings } from './+page.server';
import SettingsPage from './+page.svelte';

vi.mock('$app/state', () => ({ page: { url: new URL('http://localhost/configuracion') } }));

let db: D1Database;

beforeEach(() => {
	({ db } = createFixture());
	useTestEnvironment({ DB: db });
});

async function bodyOf(
	component: Component<never>,
	load: (event: never) => unknown,
	form: unknown
): Promise<string> {
	const data = await load({ locals: { user: ADMIN } } as never);
	return withoutComments(render(component as never, { props: { data, form } as never }).body);
}

test('the settings form is novalidate, banner first, outlining each wrong setting', async () => {
	const body = await bodyOf(SettingsPage, loadSettings, {
		errors: { COMPANY_NAME: 'Escribe un valor' }
	});
	expect(body).toMatch(FORM_IS_NOVALIDATE);
	expect(body).toMatch(BANNER_FIRST);
	expect(body).toMatch(/<input[^>]*id="COMPANY_NAME"[^>]*aria-invalid="true"/);
	expect(body).toContain('Escribe un valor</p>');
});

test('the Bre-B form is novalidate, banner first, outlining the wrong llave', async () => {
	const body = await bodyOf(BreBPage, loadBreB, {
		message: CHECK_FIELDS,
		errors: { key: 'La llave no puede pasar de 50 caracteres' },
		key: ''
	});
	expect(body).toMatch(FORM_IS_NOVALIDATE);
	expect(body).toMatch(BANNER_FIRST);
	expect(body).toMatch(/<input[^>]*id="key"[^>]*aria-invalid="true"/);
});

test('the markdown editor is novalidate, banner first, outlining its text', async () => {
	const body = await bodyOf(HelpPage, loadHelp, {
		message: 'El texto es demasiado largo',
		text: 'x'
	});
	expect(body).toMatch(FORM_IS_NOVALIDATE);
	expect(body).toMatch(BANNER_FIRST);
	expect(body).toMatch(/<textarea[^>]*id="text"[^>]*aria-invalid="true"/);
});

test('the holidays save form is novalidate with its banner first', async () => {
	const body = await bodyOf(HolidaysPage, loadHolidays, {
		message: 'Revisa la lista de festivos'
	});
	expect(body).toMatch(/<form[^>]*id="holidays"[^>]*\snovalidate/);
	expect(body).toMatch(
		/<form[^>]*id="holidays"[^>]*>\s*<div[^>]*data-form-banner[^>]*>\s*<div class="notice notice--error/
	);
	expect(body).toContain('Revisa la lista de festivos');
});
