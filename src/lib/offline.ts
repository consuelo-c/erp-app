import { error } from '@sveltejs/kit';
import {
	ALL_DISPATCH_FILTERS,
	DIRECTION_FILTERS,
	MOVER_FILTERS,
	type DispatchFilters
} from './dispatch';
import { keepCurrentTicks, type TickReport } from './alistar-ticks';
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

type JsonObject = Record<string, unknown>;

function isObject(value: unknown): value is JsonObject {
	return 'object' === typeof value && null !== value && !Array.isArray(value);
}

function isIsoDate(value: unknown): value is string {
	if ('string' !== typeof value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
		return false;
	}
	const date = new Date(`${value}T00:00:00Z`);
	return !Number.isNaN(date.getTime()) && value === date.toISOString().slice(0, 10);
}

function isStringArray(value: unknown): value is string[] {
	return Array.isArray(value) && value.every((item) => 'string' === typeof item);
}

function isListOf<T extends string>(value: unknown, allowed: readonly T[]): value is T[] {
	return Array.isArray(value) && value.every((item) => allowed.includes(item as T));
}

export type DispatchCache = {
	date: string;
	capturedAt: number;
	day: DispatchDay;
	details: Record<string, OrderDetail>;
	allows?: Record<string, DespachosAllows>;
};

function isDetail(detail: unknown): detail is OrderDetail {
	return isObject(detail) && 'money' in detail;
}

function isDispatchDay(day: unknown): day is DispatchDay {
	return isObject(day) && Array.isArray(day.rows);
}

function isDispatchCache(json: unknown): json is DispatchCache {
	if (!isObject(json) || !isIsoDate(json.date) || !Number.isSafeInteger(json.capturedAt)) {
		return false;
	}
	const { details, allows } = json;
	return (
		isDispatchDay(json.day) &&
		isObject(details) &&
		Object.values(details).every(isDetail) &&
		(undefined === allows || isObject(allows))
	);
}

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
	return isDispatchCache(json) && today === json.date ? json : null;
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
		localStorage.removeItem(TO_READY_TICKS_KEY);
		localStorage.removeItem(CHECKLIST_KEY);
		localStorage.removeItem(DISPATCH_FILTERS_KEY);
		localStorage.removeItem(OPEN_GROUPS_KEY);
		// eslint-disable-next-line no-empty -- localStorage may be blocked, full or missing
	} catch {}
}

export const CHECKLIST_KEY = 'despachos-marcas';

type Checklists = Record<string, { status: string; lines: string[] }>;

function isChecklists(json: unknown): json is Checklists {
	return (
		isObject(json) &&
		Object.values(json).every(
			(entry) => isObject(entry) && 'string' === typeof entry.status && isStringArray(entry.lines)
		)
	);
}

export function lineMark(item: { product_id: number; qty: number }): string {
	return `${item.product_id}:${item.qty}`;
}

function parseChecklists(raw: string | null): Checklists {
	try {
		const checklists: unknown = JSON.parse(raw ?? '{}');
		return isChecklists(checklists) ? checklists : {};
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

function isDispatchFilters(json: unknown): json is DispatchFilters {
	return (
		isObject(json) &&
		isListOf(json.directions, DIRECTION_FILTERS) &&
		isListOf(json.movers, MOVER_FILTERS)
	);
}

export function readDispatchFilters(raw: string | null): DispatchFilters {
	try {
		const filters: unknown = JSON.parse(raw ?? 'null');
		return isDispatchFilters(filters) ? filters : ALL_DISPATCH_FILTERS;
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

export type ProductsToReadyCache = {
	from: string;
	to: string;
	capturedAt: number;
	report: ProductsToReady;
};

function isProductsToReadyCache(json: unknown): json is ProductsToReadyCache {
	if (!isObject(json) || !isIsoDate(json.from) || !isIsoDate(json.to)) {
		return false;
	}
	const { report } = json;
	return (
		Number.isSafeInteger(json.capturedAt) &&
		isObject(report) &&
		Array.isArray(report.totals) &&
		Array.isArray(report.days)
	);
}

export function readProductsToReadyCache(raw: string | null): ProductsToReadyCache | null {
	try {
		const cache: unknown = JSON.parse(raw ?? 'null');
		return isProductsToReadyCache(cache) ? cache : null;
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

export const TO_READY_TICKS_KEY = 'alistar-marcas';

export function readToReadyTicks(raw: string | null, from: string, to: string): string[] {
	try {
		const saved: unknown = JSON.parse(raw ?? 'null');
		return isObject(saved) && `${from}..${to}` === saved.range && isStringArray(saved.ticks)
			? saved.ticks
			: [];
	} catch {
		return [];
	}
}

export function loadToReadyTicks(report: TickReport & { from: string; to: string }): string[] {
	try {
		return currentToReadyTicks(localStorage.getItem(TO_READY_TICKS_KEY), report);
	} catch {
		return [];
	}
}

export function packToReadyTicks(from: string, to: string, ticks: string[]): string {
	return JSON.stringify({ range: `${from}..${to}`, ticks });
}

export function currentToReadyTicks(
	raw: string | null,
	report: TickReport & { from: string; to: string }
): string[] {
	const saved = new Set(readToReadyTicks(raw, report.from, report.to));
	return [...keepCurrentTicks(saved, report)];
}

export function saveToReadyTicks(from: string, to: string, ticks: string[]): void {
	try {
		localStorage.setItem(TO_READY_TICKS_KEY, packToReadyTicks(from, to, ticks));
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
