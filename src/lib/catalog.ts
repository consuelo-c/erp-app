import type { SortDirection } from '#lib/list-sort.ts';
import { CATEGORY_LABELS } from '#lib/labels.ts';
import type { Category, Product } from '#lib/server/services/products.ts';

const CATEGORY_ORDER = Object.keys(CATEGORY_LABELS) as Category[];

type Catalogued = Pick<Product, 'name' | 'category' | 'variantGroup' | 'variantName'>;

export function catalogName(product: Catalogued): string {
	const { name, variantGroup, variantName } = product;
	return null === variantGroup ? name : `${variantGroup} · ${variantName}`;
}

export function sortCatalog<P extends Catalogued>(products: P[]): P[] {
	return products.toSorted(
		(first, second) =>
			CATEGORY_ORDER.indexOf(first.category) - CATEGORY_ORDER.indexOf(second.category) ||
			catalogName(first).localeCompare(catalogName(second), 'es')
	);
}

export function sortByName<P extends Catalogued>(
	products: P[],
	direction: SortDirection = 'asc'
): P[] {
	const sign = 'asc' === direction ? 1 : -1;
	return products.toSorted(
		(first, second) => sign * catalogName(first).localeCompare(catalogName(second), 'es')
	);
}

function sortThenName<P extends Catalogued>(
	products: P[],
	direction: SortDirection,
	compare: (first: P, second: P) => number
): P[] {
	const sign = 'asc' === direction ? 1 : -1;
	return sortByName(products).toSorted((first, second) => sign * compare(first, second));
}

export function sortByNumberThenName<P extends Catalogued>(
	products: P[],
	direction: SortDirection,
	value: (product: P) => number
): P[] {
	return sortThenName(products, direction, (first, second) => value(first) - value(second));
}

export function sortByTextThenName<P extends Catalogued>(
	products: P[],
	direction: SortDirection,
	value: (product: P) => string
): P[] {
	return sortThenName(products, direction, (first, second) =>
		value(first).localeCompare(value(second), 'es')
	);
}

export function sortByCategoryThenName<P extends Catalogued>(
	products: P[],
	direction: SortDirection
): P[] {
	return sortThenName(
		products,
		direction,
		(first, second) =>
			CATEGORY_ORDER.indexOf(first.category) - CATEGORY_ORDER.indexOf(second.category)
	);
}
