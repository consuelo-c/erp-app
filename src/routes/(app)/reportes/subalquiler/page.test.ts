import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import type { SubLending } from '$lib/server/services/reports';
import { searchFormLayout, withoutComments } from '$lib/test-html';
import Page from './+page.svelte';

const report: SubLending = { from: '2026-10-01', to: '2026-10-31', products: [] };

test('one GET form: Desde and Hasta, «Buscar» last, no submit on change', () => {
	const html = withoutComments(render(Page, { props: { data: { report } } as never }).body);
	expect(html).toMatch(/<form class="search-form[^"]*" method="GET"/);
	expect(html.match(/<form/g)).toHaveLength(1);
	expect(searchFormLayout(html)).toEqual({
		rows: [['Desde', 'Hasta']],
		endsWithSubmit: true,
		hasAutoSubmit: false
	});
	expect(html).toMatch(/name="desde"[^>]*value="2026-10-01"/);
	expect(html).toMatch(/name="hasta"[^>]*value="2026-10-31"/);
});
