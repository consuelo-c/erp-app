import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import type { AuditLog } from '#lib/server/services/reports.ts';
import { searchFormLayout, withoutComments } from '#lib/test-html.ts';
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
	const html = trailOf([event], { page: 1 });
	expect(html).toContain('Aprobado');
	expect(html).toContain('Pendiente');
	expect(html).not.toContain('APPROVED');
});

test('the Registro filter has one «Conteo»', () => {
	const html = trailOf([], { page: 1 });
	expect(html.match(/>Conteo</g)).toHaveLength(1);
});

test('a row shows the user once, even when the record is the user', () => {
	const html = trailOf([event], { page: 1 });
	const row = html.match(/<details class="event[^"]*"[\s\S]*?<\/details>/)![0];
	expect(row.match(/admin/g)).toHaveLength(1);
});

test('the empty state names the active range and offers «Limpiar filtros»', () => {
	const html = trailOf([], { page: 1, from: '2026-10-01', to: '2026-10-14' });
	expect(html).toContain('1 – 14 oct 2026');
	expect(html).toMatch(/<a [^>]*href="[^"]*limpiar"[^>]*>\s*Limpiar filtros/);
});
