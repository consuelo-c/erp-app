import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import type { SubLending } from '#lib/server/services/reports.ts';
import { searchFormLayout, withoutComments } from '#lib/test-html.ts';
import Page from './+page.svelte';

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

test('the intro is a plain meta line, with no banner', () => {
	const html = withoutComments(render(Page, { props: { data: { report } } as never }).body);
	expect(html).not.toContain('notice');
	expect(html).toMatch(
		/<p class="meta[^"]*"[^>]*>\s*Solo cuentan los pedidos que apartan productos/
	);
});

test('a product row shows «Faltan» as plain text, not bold', () => {
	const withProduct: SubLending = {
		...report,
		products: [
			{
				productId: 1,
				name: 'Silla',
				owned: 10,
				held: 14,
				missing: 4,
				worstDay: '2026-10-10',
				orders: []
			}
		]
	};
	const html = withoutComments(
		render(Page, { props: { data: { report: withProduct } } as never }).body
	);
	expect(html).toContain('Silla');
	expect(html).not.toMatch(/<b[^>]*>\s*Faltan/);
	expect(html).not.toContain('product__missing');
});
