import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import type { ProfitAndLoss } from '#lib/server/services/reports.ts';
import { searchFormLayout, withoutComments } from '#lib/test-html.ts';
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
		endsWithSubmit: true
	});
	expect(html).toMatch(/name="desde"[^>]*value="2026-10-01"/);
	expect(html).toMatch(/name="hasta"[^>]*value="2026-10-31"/);
});

function pageOf(overrides: Partial<ProfitAndLoss>): string {
	const data = { report: { ...report, ...overrides } };
	return withoutComments(render(Page, { props: { data } as never }).body);
}

test('a zero never carries a sign: «$0», never «$-0»', () => {
	const html = pageOf({});
	expect(html).not.toContain('$-0');
	expect(html).toContain('Gastos de transporte $0 · Pagos a transportadores $0');
});

test('only the lines with a value link to Caja; $0 lines are plain text', () => {
	const html = pageOf({
		income: { ...report.income, collected: { amount: 500000, concepts: ['INSTALLMENT'] } }
	});
	expect(html).toMatch(
		/<a [^>]*href="[^"]*caja[^"]*concepto=INSTALLMENT[^"]*"[^>]*>Recaudado<\/a>/
	);
	expect(html).not.toMatch(/<a [^>]*>Otros ingresos<\/a>/);
	expect(html).toContain('Otros ingresos');
	expect(html).not.toMatch(/<a [^>]*>Insumos<\/a>/);
});

test('the Pérdidas figures are built through the fixture and show as pesos', () => {
	const html = pageOf({
		losses: { products: [], total: 120000, withoutCost: 0 },
		uncollected: { orders: [], total: 80000, orderCount: 2 }
	});
	expect(html).toContain('$120.000');
	expect(html).toContain('Sin cobrar $80.000 en 2 pedidos');
});
