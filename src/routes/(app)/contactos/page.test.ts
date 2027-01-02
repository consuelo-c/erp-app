import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import type { ContactPage } from '#lib/server/services/contacts.ts';
import { linkTexts, searchFormLayout, withoutComments } from '#lib/test-html.ts';
import Page from './+page.svelte';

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
		hasRecords: true,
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

test('the table reads Nombre | Etiquetas | Teléfono | Contactar with «Llamar» and «WhatsApp» pills', () => {
	const html = listOf({ search: '', page: 1 });
	const headings = [...html.matchAll(/<th[^>]*>(?:<a[^>]*>)?([^<]+)/g)].map(([, text]) => text);
	expect(headings).toEqual(['Nombre', 'Etiquetas', 'Teléfono', 'Contactar']);
	expect(linkTexts(html, 'tel:+3104420000')).toContain('Llamar');
	expect(linkTexts(html, 'https://wa.me/3104420000')).toContain('WhatsApp');
});

test('the card shows the phone as a tel: link and WhatsApp as its primary action', () => {
	const html = listOf({ search: '', page: 1 });
	expect(linkTexts(html, 'tel:+3104420000').some((text) => text.includes('3104420000'))).toBe(true);
	expect(html).toMatch(/aria-label="Escribir por WhatsApp a Ana Restrepo"/);
});

test('the empty states: no records hides the filters, filters with no match say so', () => {
	const none = (filters: ContactPage['filters'], hasRecords: boolean) =>
		withoutComments(
			render(Page, {
				props: {
					data: {
						contacts: [],
						hasRecords,
						total: 0,
						pageCount: 1,
						filters,
						labels: []
					} as ContactPage
				} as never
			}).body
		);
	const empty = none({ search: '', page: 1 }, false);
	expect(empty).toContain('Aún no hay contactos.');
	expect(empty).not.toContain('<form');
	const filtered = none({ search: 'zzz', page: 1 }, true);
	expect(filtered).toContain('Ningún contacto coincide con estos filtros.');
	expect(filtered).toContain('<form');
});

test('records that every default filter hides still count: the form stays and the filters are offered', () => {
	const html = withoutComments(
		render(Page, {
			props: {
				data: {
					contacts: [],
					hasRecords: true,
					total: 0,
					pageCount: 1,
					filters: { search: '', page: 1 },
					labels: []
				} as ContactPage
			} as never
		}).body
	);
	expect(html).toContain('<form');
	expect(html).not.toContain('Aún no hay contactos.');
});
