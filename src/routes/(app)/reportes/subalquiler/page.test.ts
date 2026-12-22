import { render } from 'svelte/server';
import { expect, test, vi } from 'vitest';
import type { SubLending } from '#lib/server/services/reports.ts';
import { searchFormLayout, withoutComments } from '#lib/test-html.ts';
import Page from './+page.svelte';

vi.mock('$app/state', () => ({ page: { url: new URL('http://localhost/reportes/subalquiler') } }));

const report: SubLending = { from: '2026-10-01', to: '2026-10-31', products: [] };

test('one GET form: Desde and Hasta, «Buscar» last, no submit on change', () => {
	const html = withoutComments(render(Page, { props: { data: { report } } as never }).body);
	expect(html).toMatch(/<form class="search-form[^"]*" method="GET"/);
	expect(html.match(/<form/g)).toHaveLength(1);
	expect(searchFormLayout(html)).toEqual({
		rows: [['Desde', 'Hasta']],
		endsWithSubmit: true
	});
	expect(html).toMatch(/name="desde"[^>]*value="2026-10-01"/);
	expect(html).toMatch(/name="hasta"[^>]*value="2026-10-31"/);
});
