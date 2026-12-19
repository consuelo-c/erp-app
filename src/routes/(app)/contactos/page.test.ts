import { render } from 'svelte/server';
import { expect, test, vi } from 'vitest';
import type { ContactPage } from '#lib/server/services/contacts.ts';
import { searchFormLayout, withoutComments } from '#lib/test-html.ts';
import Page from './+page.svelte';

vi.mock('$app/state', () => ({ page: { url: new URL('http://localhost/contactos') } }));

function listOf(filters: ContactPage['filters']): string {
	const data: ContactPage = {
		contacts: [
			{
				id: 3,
				fullName: 'Ana Restrepo',
				phone: '3104420000',
				whatsapp: null,
				labels: [],
				isEmployee: false,
				hasNotes: false
			}
		],
		total: 1,
		pageCount: 1,
		filters,
		labels: []
	};
	return withoutComments(render(Page, { props: { data } as never }).body);
}

test('one GET form: the labelled text and Etiqueta, «Buscar» last, no search as you type', () => {
	const html = listOf({ search: 'restrepo', page: 1 });
	expect(html).toMatch(/<form class="search-form[^"]*" method="GET"/);
	expect(html.match(/<form/g)).toHaveLength(1);
	expect(searchFormLayout(html)).toEqual({
		rows: [['Nombre, teléfono, usuario (WA) o NIT', 'Etiqueta']],
		endsWithSubmit: true
	});
	expect(html).toMatch(/name="texto"[^>]*value="restrepo"/);
	expect(html).not.toMatch(/class="search"/);
});

test('«Nuevo contacto» sits in the header, none at the bottom', () => {
	const html = listOf({ search: '', page: 1 });
	expect(html).toMatch(/class="list-action[^"]*" href="\/contactos\/nuevo"/);
	expect(html).not.toContain('screen__action');
});
