// Despachos with no signal: today's list and its orders' details, saved on the phone each time the
// list loads with signal, shown read-only when the network fails. Never another day's, never stale.

import { error } from '@sveltejs/kit';
import { z } from 'zod';
import {
	ALL_DISPATCH_FILTERS,
	DIRECTION_FILTERS,
	MOVER_FILTERS,
	type DispatchFilters
} from './dispatch';
import type { DispatchDay } from './server/services/dispatch';
import type { OrderDetail } from './server/services/orders';
import type { ProductsToReady } from './server/services/reports';

/**
 * An endpoint's JSON, or null when there's no network. Only a failed fetch means offline: an HTTP
 * error (no session, no such order) is thrown as itself, for the error screen.
 */
export async function fetchJson<T>(
	fetch: typeof globalThis.fetch,
	href: string
): Promise<T | null> {
	let response: Response;
	try {
		// Asked as JSON, so an error comes back as `{ message }` and not as an HTML page.
		response = await fetch(href, { headers: { accept: 'application/json' } });
	} catch {
		return null;
	}
	if (!response.ok) {
		// An expired or revoked session: the copy goes with it, as on logging out.
		if (401 === response.status) {
			clearDispatchCache();
		}
		// SvelteKit's own error JSON, `{ message }`; anything else falls back to a generic message.
		const body = (await response.json().catch(() => null)) as { message?: string } | null;
		error(response.status, body?.message ?? 'No se pudo cargar');
	}
	return response.json();
}

export const DISPATCH_CACHE_KEY = 'despachos';

/** Shown when there's no network and no copy of today's: different from an empty day. */
export const NO_CACHE_MESSAGE = 'No hay datos descargados para hoy';

// ponytail: the envelope is checked, the rows and details are trusted as this app wrote them; a
// deploy that reshapes them only matters until the next load with signal overwrites the copy. A
// detail saved before the money statement has no `money`: the whole copy reads as missing.
const dispatchCacheSchema = z.object({
	date: z.iso.date(),
	capturedAt: z.number().int(),
	day: z.custom<DispatchDay>((day) => Array.isArray((day as DispatchDay | null)?.rows)),
	details: z.record(
		z.string(),
		z.custom<OrderDetail>(
			(detail) => 'object' === typeof detail && null !== detail && 'money' in detail
		)
	)
});

export type DispatchCache = z.infer<typeof dispatchCacheSchema>;

/** The saved copy if it's `today`'s; a missing, malformed or older one is nothing. */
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

// Storage can be full, blocked or missing (a private window): the screens work without it.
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
	} catch {
		// No copy this time: the next load with signal tries again.
	}
}

// Without a session the phone keeps no clients' data: offline, nothing else would stop it showing.
// The checklists and the filters go with it: they're the same phone's notes on the same list. So
// does Alistar's copy, which names clients too.
export function clearDispatchCache(): void {
	try {
		localStorage.removeItem(DISPATCH_CACHE_KEY);
		localStorage.removeItem(PRODUCTS_TO_READY_CACHE_KEY);
		localStorage.removeItem(CHECKLIST_KEY);
		localStorage.removeItem(DISPATCH_FILTERS_KEY);
	} catch {
		// Storage blocked or missing: there's no copy to clear.
	}
}

// The lines the warehouse or the driver has ticked on this phone: a visual aid, never sent to the
// server, kept only so a reload doesn't lose the count. One list per order, for its current status.
export const CHECKLIST_KEY = 'despachos-marcas';

const checklistsSchema = z.record(
	z.string(),
	z.object({ status: z.string(), lines: z.array(z.string()) })
);

type Checklists = z.infer<typeof checklistsSchema>;

/** A line's tick carries its quantity: a line Ventas changes after it was ticked comes back unticked. */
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

/** The order's ticked lines; another status's list is a finished stage's, so it starts empty. */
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
	} catch {
		// Not kept this time: the ticks on screen still work until a reload.
	}
}

// Despachos' five tiles, kept on the phone across days and reopenings until logging out.
export const DISPATCH_FILTERS_KEY = 'despachos-filtros';

// A Phase 30 value ({direction, mover}) doesn't fit, so it reads as every tile ticked.
const dispatchFiltersSchema = z.object({
	directions: z.array(z.enum(DIRECTION_FILTERS)),
	movers: z.array(z.enum(MOVER_FILTERS))
});

/** The saved tiles; missing, malformed or unknown ones are every tile ticked. */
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
	} catch {
		// Not kept this time: the tiles still filter until a reload.
	}
}

// Alistar with no signal: the last report loaded with signal, whatever its range or day, saved
// apart from Despachos' so neither overwrites the other.
export const PRODUCTS_TO_READY_CACHE_KEY = 'alistar';

/** Shown when there's no network and no copy of Alistar's. */
export const NO_PRODUCTS_TO_READY_CACHE_MESSAGE = 'No hay datos descargados de Alistar';

// ponytail: as Despachos', the envelope is checked and the report trusted as this app wrote it.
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

/** The saved copy, with no "today" check: the last one is shown whatever its date. */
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
	} catch {
		// No copy this time: the next load with signal tries again.
	}
}
