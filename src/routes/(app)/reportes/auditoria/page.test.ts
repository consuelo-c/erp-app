import { render } from 'svelte/server';
import { expect, test, vi } from 'vitest';
import type { AuditLog } from '$lib/server/services/reports';
import { searchFormLayout, withoutComments } from '$lib/test-html';
import Page from './+page.svelte';

vi.mock('$app/state', () => ({ page: { url: new URL('http://localhost/reportes/auditoria') } }));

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
		endsWithSubmit: true,
		hasAutoSubmit: false
	});
	expect(html).toMatch(/name="desde"[^>]*value="2026-10-01"/);
	expect(html).toMatch(/<option value="ana"[^>]*selected/);
	expect(html).not.toContain('search-button');
});
