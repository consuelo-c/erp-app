import { CATEGORY_LABELS } from '#lib/labels.ts';
import type { Category, Product } from '#lib/server/services/products.ts';

const CATEGORY_ORDER = Object.keys(CATEGORY_LABELS) as Category[];

export function catalogName(product: Product): string {
	const { name, variantGroup, variantName } = product;
	return null === variantGroup ? name : `${variantGroup} · ${variantName}`;
}

export function sortCatalog<P extends Product>(products: P[]): P[] {
	return products.toSorted(
		(first, second) =>
			CATEGORY_ORDER.indexOf(first.category) - CATEGORY_ORDER.indexOf(second.category) ||
			catalogName(first).localeCompare(catalogName(second), 'es')
	);
}
