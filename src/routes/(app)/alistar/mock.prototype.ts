// PROTOTYPE: throwaway sample data for the Alistar structure prototype (#1406), never merged.
// Used when the real report is empty or the URL has `?datos=mock`.
import type { ProductsToReady } from '#lib/server/services/reports.ts';

const DAYS: [string, [string, number][]][] = [
	[
		'2027-01-08',
		[
			['Camino de mesa dorado', 6],
			['Copa de vino', 120],
			['Forro de silla blanco', 100],
			['Mantel redondo blanco 2,70 m', 10],
			['Mesa redonda 10 puestos', 10],
			['Servilleta de tela blanca', 100]
		]
	],
	[
		'2027-01-09',
		[
			['Carpa 6 × 6 m', 2],
			['Copa de vino', 60],
			['Mantel rectangular marfil', 8],
			['Mantel redondo blanco 2,70 m', 14],
			['Plato base dorado', 140],
			['Servilleta de tela blanca', 140],
			['Silla Tiffany blanca', 140]
		]
	],
	[
		'2027-01-10',
		[
			['Forro de silla blanco', 40],
			['Mantel redondo blanco 2,70 m', 4],
			['Servilleta de tela vino tinto', 40],
			['Silla Tiffany blanca', 40]
		]
	]
];

const key = (name: string) => name.toLowerCase().replaceAll(/\W+/g, '-');

const days = DAYS.map(([date, products]) => ({
	date,
	products: products.map(([name, qty]) => ({ key: key(name), name, qty, orders: [] }))
}));

const totals = [
	...days
		.flatMap((day) => day.products)
		.reduce((sum, { key, name, qty }) => {
			const current = sum.get(key) ?? { key, name, qty: 0 };
			return sum.set(key, { ...current, qty: current.qty + qty });
		}, new Map<string, { key: string; name: string; qty: number }>())
		.values()
].toSorted((first, second) => first.name.localeCompare(second.name, 'es'));

export const MOCK_REPORT: ProductsToReady = { from: '2027-01-04', to: '2027-01-10', totals, days };
