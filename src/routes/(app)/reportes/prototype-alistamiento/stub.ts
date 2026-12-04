// PROTOTYPE (#834), throwaway: stub data for the warehouse report's variants. Never merged.
// Orders delivered 1–7 Dec 2026, not yet delivered; «Otro producto» lines carry no category.

export type StubLine = {
	orderId: number;
	client: string;
	deliveryDate: string;
	deliveryTime: string;
	qty: number;
};
export type StubProduct = { name: string; category: string | null; lines: StubLine[] };

const order = (orderId: number, client: string, [deliveryDate, deliveryTime]: string[]) => ({
	orderId,
	client,
	deliveryDate,
	deliveryTime
});
const o123 = order(123, 'Laura Gómez', ['2026-12-04', '9:00 a. m.']);
const o456 = order(456, 'Fundación Sol', ['2026-12-05', '7:30 a. m.']);
const o789 = order(789, 'Carlos Restrepo', ['2026-12-05', '2:00 p. m.']);
const o801 = order(801, 'Colegio San José', ['2026-12-06', '8:00 a. m.']);

export const STUB_FROM = '2026-11-30';
export const STUB_TO = '2026-12-06';
export const STUB_CAPTURED = '7:42 a. m.';

export const STUB_PRODUCTS: StubProduct[] = [
	{
		name: 'Sillas Tiffany',
		category: 'Sillas y mesas',
		lines: [
			{ ...o123, qty: 100 },
			{ ...o456, qty: 50 }
		]
	},
	{
		name: 'Tablones',
		category: 'Sillas y mesas',
		lines: [
			{ ...o456, qty: 30 },
			{ ...o789, qty: 20 }
		]
	},
	{
		name: 'Mesa redonda 10 puestos',
		category: 'Sillas y mesas',
		lines: [{ ...o801, qty: 12 }]
	},
	{
		name: 'Sobremanteles rojos',
		category: 'Manteles y ruches',
		lines: [{ ...o123, qty: 60 }]
	},
	{
		name: 'Mantel blanco redondo',
		category: 'Manteles y ruches',
		lines: [
			{ ...o456, qty: 25 },
			{ ...o789, qty: 10 },
			{ ...o801, qty: 12 }
		]
	},
	{
		name: 'Copa de vino',
		category: 'Cristalería',
		lines: [
			{ ...o123, qty: 120 },
			{ ...o789, qty: 80 }
		]
	},
	{
		name: 'Copa de agua',
		category: 'Cristalería',
		lines: [{ ...o123, qty: 120 }]
	},
	{
		name: 'Tenedor de mesa',
		category: 'Cubiertos',
		lines: [
			{ ...o456, qty: 150 },
			{ ...o801, qty: 120 }
		]
	},
	{
		name: 'Torta de chocolate',
		category: null,
		lines: [{ ...o789, qty: 1 }]
	}
];

export const total = (product: StubProduct) =>
	product.lines.reduce((sum, line) => sum + line.qty, 0);

/** Catalog categories in the catalog's order, «Otros» last. */
export function byCategory(products: StubProduct[]) {
	const groups = Map.groupBy(products, (product) => product.category ?? 'Otros');
	return [...groups].map(([category, items]) => ({ category, items }));
}
