// PROTOTYPE for #1204, throwaway: real products, every count is mock state in the browser.
import { POLICIES } from '#lib/roles.ts';
import { requireRole } from '#lib/server/actor.ts';
import { getDb } from '#lib/server/platform.ts';
import { listProducts } from '#lib/server/services/products.ts';
import { catalogName, sortCatalog } from '../productos/catalog';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
	requireRole(locals.user, POLICIES.inventoryCount);
	const { products } = await listProducts(getDb(), {}, locals.user);
	return {
		products: sortCatalog(products.filter((product) => product.isActive)).map((product) => ({
			id: product.id,
			name: catalogName(product),
			category: product.category,
			stock: product.totalQuantity
		}))
	};
};
