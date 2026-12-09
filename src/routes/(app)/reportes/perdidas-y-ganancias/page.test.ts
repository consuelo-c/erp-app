import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import type { ProfitAndLoss } from '$lib/server/services/reports';
import { searchFormLayout, withoutComments } from '$lib/test-html';
import Page from './+page.svelte';

const line = { amount: 0, concepts: [] };

const report: ProfitAndLoss = {
	from: '2026-10-01',
	to: '2026-10-31',
	income: {
		collected: line,
		otherIncome: line,
		damageCharges: { ...line, orderCount: 0 },
		total: 0
	},
	expenses: {
		transport: { ...line, transportExpenses: 0, carrierPayments: 0 },
		supplies: line,
		salaries: { ...line, weekCount: 0 },
		rent: line,
		other: line,
		total: 0
	},
	result: 0,
	sold: { count: 0, rental: 0, transport: 0, total: 0 },
	losses: { products: [], total: 0, withoutCost: 0 },
	uncollected: { orders: [], total: 0, orderCount: 0 }
};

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
