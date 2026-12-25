import { error } from '@sveltejs/kit';
import { z } from 'zod';
import {
	ALL_DISPATCH_FILTERS,
	DIRECTION_FILTERS,
	MOVER_FILTERS,
	type DispatchFilters
} from './dispatch';
import type { DispatchDay } from './server/services/dispatch';
import type { DespachosAllows, OrderDetail } from './server/services/orders';
import type { ProductsToReady } from './server/services/reports';

export async function fetchJson<T>(
	fetch: typeof globalThis.fetch,
	href: string
): Promise<T | null> {
	let response: Response;
	try {
		response = await fetch(href, { headers: { accept: 'application/json' } });
	} catch {
		return null;
	}
	if (!response.ok) {
		if (401 === response.status) {
			clearDispatchCache();
		}
		const body = (await response.json().catch(() => null)) as { message?: string } | null;
		error(response.status, body?.message ?? 'No se pudo cargar');
	}
	return response.json();
}

export const DISPATCH_CACHE_KEY = 'despachos';

export const NO_CACHE_MESSAGE = 'No hay datos descargados para hoy';

const dispatchCacheSchema = z.object({
	date: z.iso.date(),
	capturedAt: z.number().int(),
	day: z.custom<DispatchDay>((day) => Array.isArray((day as DispatchDay | null)?.rows)),
	details: z.record(
		z.string(),
		z.custom<OrderDetail>(
			(detail) => 'object' === typeof detail && null !== detail && 'money' in detail
		)
	),
	allows: z.record(z.string(), z.custom<DespachosAllows>()).optional()
});

export type DispatchCache = z.infer<typeof dispatchCacheSchema>;

export function readDispatchCache(raw: string | null, today: string): DispatchCache | null {
	if (null === raw) {
		return null;
	}
	let json: unknown;
	try {
		json = JSON.parse(raw);
	} catch {
		return null;
	}
	const cache = dispatchCacheSchema.safeParse(json);
	return cache.success && today === cache.data.date ? cache.data : null;
}

export function loadDispatchCache(today: string): DispatchCache | null {
	try {
		return readDispatchCache(localStorage.getItem(DISPATCH_CACHE_KEY), today);
	} catch {
		return null;
	}
}

export function saveDispatchCache(cache: DispatchCache): void {
	try {
		localStorage.setItem(DISPATCH_CACHE_KEY, JSON.stringify(cache));
		// eslint-disable-next-line no-empty -- localStorage may be blocked, full or missing
	} catch {}
}

export function clearDispatchCache(): void {
	try {
		localStorage.removeItem(DISPATCH_CACHE_KEY);
		localStorage.removeItem(PRODUCTS_TO_READY_CACHE_KEY);
		localStorage.removeItem(CHECKLIST_KEY);
		localStorage.removeItem(DISPATCH_FILTERS_KEY);
		localStorage.removeItem(OPEN_GROUPS_KEY);
		// eslint-disable-next-line no-empty -- localStorage may be blocked, full or missing
	} catch {}
}

export const CHECKLIST_KEY = 'despachos-marcas';

const checklistsSchema = z.record(
	z.string(),
	z.object({ status: z.string(), lines: z.array(z.string()) })
);

type Checklists = z.infer<typeof checklistsSchema>;

export function lineMark(item: { product_id: number; qty: number }): string {
	return `${item.product_id}:${item.qty}`;
}

function parseChecklists(raw: string | null): Checklists {
	try {
		const checklists = checklistsSchema.safeParse(JSON.parse(raw ?? '{}'));
		return checklists.success ? checklists.data : {};
	} catch {
		return {};
	}
}

export function readChecklist(raw: string | null, orderId: string, status: string): string[] {
	const checklist = parseChecklists(raw)[orderId];
	return status === checklist?.status ? checklist.lines : [];
}

export function loadChecklist(orderId: string, status: string): string[] {
	try {
		return readChecklist(localStorage.getItem(CHECKLIST_KEY), orderId, status);
	} catch {
		return [];
	}
}

export function saveChecklist(orderId: string, status: string, lines: string[]): void {
	try {
		const checklists = parseChecklists(localStorage.getItem(CHECKLIST_KEY));
		checklists[orderId] = { status, lines };
		localStorage.setItem(CHECKLIST_KEY, JSON.stringify(checklists));
		// eslint-disable-next-line no-empty -- localStorage may be blocked, full or missing
	} catch {}
}

export const DISPATCH_FILTERS_KEY = 'despachos-filtros';

const dispatchFiltersSchema = z.object({
	directions: z.array(z.enum(DIRECTION_FILTERS)),
	movers: z.array(z.enum(MOVER_FILTERS))
});

export function readDispatchFilters(raw: string | null): DispatchFilters {
	try {
		const filters = dispatchFiltersSchema.safeParse(JSON.parse(raw ?? 'null'));
		return filters.success ? filters.data : ALL_DISPATCH_FILTERS;
	} catch {
		return ALL_DISPATCH_FILTERS;
	}
}

export function loadDispatchFilters(): DispatchFilters {
	try {
		return readDispatchFilters(localStorage.getItem(DISPATCH_FILTERS_KEY));
	} catch {
		return ALL_DISPATCH_FILTERS;
	}
}

export function saveDispatchFilters(filters: DispatchFilters): void {
	try {
		localStorage.setItem(DISPATCH_FILTERS_KEY, JSON.stringify(filters));
		// eslint-disable-next-line no-empty -- localStorage may be blocked, full or missing
	} catch {}
}

export const PRODUCTS_TO_READY_CACHE_KEY = 'alistar';

export const NO_PRODUCTS_TO_READY_CACHE_MESSAGE = 'No hay datos descargados de Alistar';

const productsToReadyCacheSchema = z.object({
	from: z.iso.date(),
	to: z.iso.date(),
	capturedAt: z.number().int(),
	report: z.custom<ProductsToReady>((report) => {
		const { totals, days } = (report ?? {}) as Partial<ProductsToReady>;
		return Array.isArray(totals) && Array.isArray(days);
	})
});

export type ProductsToReadyCache = z.infer<typeof productsToReadyCacheSchema>;

export function readProductsToReadyCache(raw: string | null): ProductsToReadyCache | null {
	try {
		const cache = productsToReadyCacheSchema.safeParse(JSON.parse(raw ?? 'null'));
		return cache.success ? cache.data : null;
	} catch {
		return null;
	}
}

export function loadProductsToReadyCache(): ProductsToReadyCache | null {
	try {
		return readProductsToReadyCache(localStorage.getItem(PRODUCTS_TO_READY_CACHE_KEY));
	} catch {
		return null;
	}
}

export function saveProductsToReadyCache(cache: ProductsToReadyCache): void {
	try {
		localStorage.setItem(PRODUCTS_TO_READY_CACHE_KEY, JSON.stringify(cache));
		// eslint-disable-next-line no-empty -- localStorage may be blocked, full or missing
	} catch {}
}

export const OPEN_GROUPS_KEY = 'menu-open-groups';

export function readOpenGroups(raw: string | null): string[] {
	try {
		const labels: unknown = JSON.parse(raw ?? '[]');
		return Array.isArray(labels)
			? labels.filter((label): label is string => 'string' === typeof label)
			: [];
	} catch {
		return [];
	}
}

export function loadOpenGroups(): string[] {
	try {
		return readOpenGroups(localStorage.getItem(OPEN_GROUPS_KEY));
	} catch {
		return [];
	}
}

export function saveOpenGroups(labels: string[]): void {
	try {
		localStorage.setItem(OPEN_GROUPS_KEY, JSON.stringify(labels));
		// eslint-disable-next-line no-empty -- localStorage may be blocked, full or missing
	} catch {}
}
