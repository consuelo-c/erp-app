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

export function sortCountSheet<P extends Catalogued & { pending: unknown }>(products: P[]): P[] {
	const hasPendingCount = (product: P) => null !== product.pending;
	const sorted = sortCatalog(products);
	const pending = sorted.filter(hasPendingCount);
	const settled = sorted.filter((product) => !hasPendingCount(product));
	return [...pending, ...settled];
}
