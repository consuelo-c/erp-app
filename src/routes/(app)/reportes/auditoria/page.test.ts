import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import type { AuditLog } from '#lib/server/services/reports.ts';
import { searchFormLayout, withoutComments } from '#lib/test-html.ts';
import Details from './AuditDetails.svelte';
import Page from './+page.svelte';

function logOf(filters: AuditLog['filters']): string {
	const data = {
		events: [],
		total: 0,
		pageCount: 1,
		filters,
		usernames: ['ana'],
		today: '2026-10-14'
	};
	return withoutComments(render(Page, { props: { data } as never }).body);
}

test('one GET form, always visible: the dates first, then Usuario, Registro and Acción, «Buscar» last', () => {
	const html = logOf({ page: 1, from: '2026-10-01', to: '2026-10-14', username: 'ana' });
	expect(html).toMatch(/<form class="search-form[^"]*" method="GET"/);
	expect(html.match(/<form/g)).toHaveLength(1);
	expect(searchFormLayout(html)).toEqual({
		rows: [
			['Desde', 'Hasta'],
			['Usuario', 'Registro', 'Acción']
		],
		endsWithSubmit: true
	});
	expect(html).toMatch(/name="desde"[^>]*value="2026-10-01"/);
	expect(html).toMatch(/<option value="ana"[^>]*selected/);
	expect(html).not.toContain('search-button');
});

const event: AuditLog['events'][number] = {
	id: 1,
	createdAt: Date.UTC(2026, 9, 14, 15),
	username: 'admin',
	entityType: 'PRODUCT_COUNT',
	entityId: 3,
	entityKey: null,
	action: 'LOGIN',
	changes: [{ column: 'status', before: 'PENDING', after: 'APPROVED' }],
	reason: null,
	ip: null,
	userAgent: null,
	link: { href: '/logins/3', label: 'admin' }
};

function trailOf(events: AuditLog['events'], filters: AuditLog['filters']): string {
	const data = {
		events,
		total: events.length,
		pageCount: 1,
		filters,
		usernames: ['ana'],
		today: '2026-10-14'
	};
	return withoutComments(render(Page, { props: { data } as never }).body);
}

test('raw values go through labels.ts: APPROVED reads «Aprobado»', () => {
	const html = withoutComments(render(Details, { props: { event } as never }).body);
	expect(html).toContain('Aprobado');
	expect(html).toContain('Pendiente');
	expect(html).not.toContain('APPROVED');
});

test('the Registro filter has one «Conteo»', () => {
	const html = trailOf([], { page: 1, username: 'ana' });
	expect(html.match(/>Conteo</g)).toHaveLength(1);
});

test('the log is a table of Fecha | Usuario | Acción | Registro | Ver registro, with no sort of its own', () => {
	const html = trailOf([event], { page: 1 });
	const headings = [...html.matchAll(/<th[^>]*>([\s\S]*?)<\/th>/g)].map(([, heading]) =>
		heading.replace(/<[^>]+>/g, '').trim()
	);
	expect(headings).toEqual(['Fecha', 'Usuario', 'Acción', 'Registro', 'Ver registro']);
	expect(html).not.toContain('<details');
	expect(html).not.toContain('orden=');
});

test('a row opens its details under itself, closed at first, and «Ver registro» links on its own', () => {
	const html = trailOf([event], { page: 1 });
	expect(html).toMatch(/<button[^>]*class="row-link[^"]*"[^>]*aria-expanded="false"/);
	expect(html).toMatch(/<a class="pill[^"]*"[^>]*href="\/logins\/3[^"]*"[^>]*>\s*Ver registro/);
	expect(html).not.toContain('Aprobado');
});

test('a record with no screen says so', () => {
	const html = trailOf([{ ...event, link: null }], { page: 1 });
	expect(html).toContain('sin página');
});

test('with no events at all the log says so and hides the filters', () => {
	const html = trailOf([], { page: 1 });
	expect(html).toContain('Aún no hay registros.');
	expect(html).not.toContain('<form');
});

test('filters that leave nothing say so and keep the form', () => {
	const html = trailOf([], { page: 1, from: '2026-10-01', to: '2026-10-14' });
	expect(html).toContain('Ningún registro coincide con estos filtros.');
	expect(html).toContain('<form');
	expect(html).not.toContain('Limpiar filtros');
});
