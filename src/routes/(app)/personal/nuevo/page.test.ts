import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import Page from './+page.svelte';

test('a new employee takes «Nota», its first nota, and keeps it after a refused save', () => {
	const data = { today: '2026-12-04' };
	const empty = render(Page, { props: { data, form: null } as never }).body;
	expect(empty).toContain('name="note"');
	expect(empty).toContain('La ve todo el equipo, nunca el cliente.');
	const form = { message: 'Revisa los campos', errors: {}, values: { note: 'Pide permiso' } };
	const refused = render(Page, { props: { data, form } as never }).body;
	expect(refused).toMatch(/name="note"[^>]*>Pide permiso<\/textarea>/);
});
