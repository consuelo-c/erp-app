import { expect, test, vi } from 'vitest';
import {
	CHECKLIST_KEY,
	clearDispatchCache,
	DISPATCH_CACHE_KEY,
	DISPATCH_FILTERS_KEY,
	OPEN_GROUPS_KEY,
	readOpenGroups,
	fetchJson,
	lineMark,
	PRODUCTS_TO_READY_CACHE_KEY,
	TO_READY_TICKS_KEY,
	currentToReadyTicks,
	packToReadyTicks,
	readToReadyTicks,
	readChecklist,
	readDispatchCache,
	readDispatchFilters,
	readProductsToReadyCache
} from './offline';

const cache = {
	date: '2026-10-26',
	capturedAt: 1793020440,
	day: { today: '2026-10-26', date: '2026-10-26', rows: [] },
	details: { 1043: { id: 1043, money: { rows: [], concepts: {} } } }
};

test("today's copy is returned", () => {
	expect(readDispatchCache(JSON.stringify(cache), '2026-10-26')).toEqual(cache);
});

test("another day's copy isn't shown: yesterday's data is worse than none", () => {
	expect(readDispatchCache(JSON.stringify(cache), '2026-10-27')).toBeNull();
});

test('a missing or malformed copy is nothing', () => {
	expect(readDispatchCache(null, '2026-10-26')).toBeNull();
	expect(readDispatchCache('{"date":', '2026-10-26')).toBeNull();
	expect(readDispatchCache(JSON.stringify({ ...cache, day: null }), '2026-10-26')).toBeNull();
	expect(readDispatchCache(JSON.stringify({ ...cache, date: 'hoy' }), '2026-10-26')).toBeNull();
	expect(
		readDispatchCache(JSON.stringify({ ...cache, details: { 1043: null } }), '2026-10-26')
	).toBeNull();
});

test("a copy saved before the money statement is missing: it's refetched, never shown without its rows", () => {
	const old = { ...cache, details: { 1043: { id: 1043 } } };
	expect(readDispatchCache(JSON.stringify(old), '2026-10-26')).toBeNull();
});

test("a 401 clears the copy: without a session the phone keeps no clients' data", async () => {
	const storage = new Map([[DISPATCH_CACHE_KEY, JSON.stringify(cache)]]);
	vi.stubGlobal('localStorage', { removeItem: (key: string) => storage.delete(key) });
	const fetch = async () => Response.json({ message: 'Inicia sesión' }, { status: 401 });
	await expect(fetchJson(fetch, '/sesion')).rejects.toMatchObject({ status: 401 });
	expect(storage.has(DISPATCH_CACHE_KEY)).toBe(false);
	vi.unstubAllGlobals();
});

const checklists = JSON.stringify({ 1043: { status: 'CONFIRMED', lines: ['7:20', '9:4'] } });

test("an order's ticks are kept for its current status", () => {
	expect(readChecklist(checklists, '1043', 'CONFIRMED')).toEqual(['7:20', '9:4']);
	expect(readChecklist(checklists, '1044', 'CONFIRMED')).toEqual([]);
});

test('a status change starts an empty list: the driver checks the load again', () => {
	expect(readChecklist(checklists, '1043', 'PICKED')).toEqual([]);
});

test("a line whose quantity changed isn't ticked any more", () => {
	const lines = readChecklist(checklists, '1043', 'CONFIRMED');
	expect(lines).toContain(lineMark({ product_id: 7, qty: 20 }));
	expect(lines).not.toContain(lineMark({ product_id: 7, qty: 24 }));
});

test('missing or malformed ticks are none', () => {
	expect(readChecklist(null, '1043', 'CONFIRMED')).toEqual([]);
	expect(readChecklist('{"1043":', '1043', 'CONFIRMED')).toEqual([]);
	expect(readChecklist('{"1043":{"lines":"7:20"}}', '1043', 'CONFIRMED')).toEqual([]);
});

test("logging out clears the ticks, the filters and Alistar's copy with Despachos'", () => {
	const storage = new Map([
		[DISPATCH_CACHE_KEY, JSON.stringify(cache)],
		[CHECKLIST_KEY, checklists],
		[DISPATCH_FILTERS_KEY, '{"directions":["PICKUPS"],"movers":["CLIENT"]}'],
		[PRODUCTS_TO_READY_CACHE_KEY, JSON.stringify(toReady)],
		[TO_READY_TICKS_KEY, '{"range":"a..b","ticks":[]}'],
		[OPEN_GROUPS_KEY, '["Dinero"]']
	]);
	vi.stubGlobal('localStorage', { removeItem: (key: string) => storage.delete(key) });
	clearDispatchCache();
	expect(storage.size).toBe(0);
	vi.unstubAllGlobals();
});

test('the open menu groups read back as labels; broken or missing values are none', () => {
	expect(readOpenGroups('["Dinero","Horas"]')).toEqual(['Dinero', 'Horas']);
	expect(readOpenGroups('["Dinero",3]')).toEqual(['Dinero']);
	expect(readOpenGroups('{"a":1}')).toEqual([]);
	expect(readOpenGroups('["Dinero"')).toEqual([]);
	expect(readOpenGroups(null)).toEqual([]);
});

test("Despachos' saved tiles come back as saved, an empty group included", () => {
	const saved = { directions: ['PICKUPS'], movers: ['CARRIER', 'CLIENT'] };
	expect(readDispatchFilters(JSON.stringify(saved))).toEqual(saved);
	const noDirection = { directions: [], movers: ['COMPANY'] };
	expect(readDispatchFilters(JSON.stringify(noDirection))).toEqual(noDirection);
});

test('a Phase 30, broken, unknown or missing value reads as every tile ticked', () => {
	const every = {
		directions: ['DELIVERIES', 'PICKUPS'],
		movers: ['COMPANY', 'CARRIER', 'CLIENT']
	};
	expect(readDispatchFilters('{"direction":"PICKUPS","mover":"CLIENT"}')).toEqual(every);
	expect(readDispatchFilters('{"direction":"ALL","mover":"ALL"}')).toEqual(every);
	expect(readDispatchFilters(null)).toEqual(every);
	expect(readDispatchFilters('{"directions":')).toEqual(every);
	expect(readDispatchFilters('{"directions":["PICKUPS"],"movers":["TRUCK"]}')).toEqual(every);
	expect(readDispatchFilters('{"directions":["ALL"],"movers":["CLIENT"]}')).toEqual(every);
});

const toReady = {
	from: '2026-11-23',
	to: '2026-11-29',
	capturedAt: 1793020440,
	report: { from: '2026-11-23', to: '2026-11-29', totals: [], days: [] }
};

test("Alistar's copy is returned whatever its range or date: the last one is all there is", () => {
	expect(readProductsToReadyCache(JSON.stringify(toReady))).toEqual(toReady);
});

test("Alistar's copy saved before the mark on its orders still opens", () => {
	const old = {
		...toReady,
		report: {
			...toReady.report,
			days: [
				{
					date: '2026-11-24',
					products: [
						{
							key: '3',
							name: 'Silla',
							qty: 2,
							orders: [{ orderId: 1, clientName: 'Laura', time: '08:00', qty: 2 }]
						}
					]
				}
			]
		}
	};
	expect(readProductsToReadyCache(JSON.stringify(old))).toEqual(old);
});

test("a missing or malformed copy of Alistar's is nothing", () => {
	expect(readProductsToReadyCache(null)).toBeNull();
	expect(readProductsToReadyCache('{"from":')).toBeNull();
	expect(readProductsToReadyCache(JSON.stringify({ ...toReady, from: 'lunes' }))).toBeNull();
	expect(readProductsToReadyCache(JSON.stringify({ ...toReady, capturedAt: null }))).toBeNull();
	expect(readProductsToReadyCache(JSON.stringify({ ...toReady, report: null }))).toBeNull();
	expect(
		readProductsToReadyCache(JSON.stringify({ ...toReady, report: { totals: [] } }))
	).toBeNull();
});

test('a copy with a missing or wrong date, or a non-integer capturedAt, is nothing', () => {
	const noDate = { ...cache, date: undefined };
	expect(readDispatchCache(JSON.stringify(noDate), '2026-10-26')).toBeNull();
	expect(readDispatchCache(JSON.stringify({ ...cache, date: 20261026 }), '2026-10-26')).toBeNull();
	expect(
		readDispatchCache(JSON.stringify({ ...cache, date: '2026-02-30' }), '2026-10-26')
	).toBeNull();
	expect(readDispatchCache(JSON.stringify({ ...cache, capturedAt: 1.5 }), '2026-10-26')).toBeNull();
	expect(readDispatchCache(JSON.stringify({ ...cache, capturedAt: '1' }), '2026-10-26')).toBeNull();
});

test('a copy whose day has no rows is nothing', () => {
	const day = { today: '2026-10-26', date: '2026-10-26' };
	expect(readDispatchCache(JSON.stringify({ ...cache, day }), '2026-10-26')).toBeNull();
});

test('filters with an unknown direction or mover fall back to showing everything', () => {
	const all = readDispatchFilters(null);
	expect(
		readDispatchFilters('{"directions":["DELIVERIES","SIDEWAYS"],"movers":["COMPANY"]}')
	).toEqual(all);
	expect(readDispatchFilters('{"directions":["PICKUPS"],"movers":["ROBOT"]}')).toEqual(all);
	expect(readDispatchFilters('{"directions":["PICKUPS"],"movers":["CLIENT"]}')).toEqual({
		directions: ['PICKUPS'],
		movers: ['CLIENT']
	});
});

test('a checklist with a non-string line is none', () => {
	const raw = JSON.stringify({ 1043: { status: 'CONFIRMED', lines: ['7:20', 9] } });
	expect(readChecklist(raw, '1043', 'CONFIRMED')).toEqual([]);
});

test('Alistar ticks come back only for the range they were made in', () => {
	const raw = JSON.stringify({ range: '2026-11-23..2026-11-29', ticks: ['total|3|120'] });
	expect(readToReadyTicks(raw, '2026-11-23', '2026-11-29')).toEqual(['total|3|120']);
	expect(readToReadyTicks(raw, '2026-11-30', '2026-12-06')).toEqual([]);
	expect(readToReadyTicks('{"range":', '2026-11-23', '2026-11-29')).toEqual([]);
	expect(readToReadyTicks(null, '2026-11-23', '2026-11-29')).toEqual([]);
});

const weekReport = {
	from: '2026-11-23',
	to: '2026-11-29',
	totals: [{ key: '3', qty: 120 }],
	days: [{ date: '2026-11-23', products: [{ key: '3', qty: 120 }] }]
};

test('Alistar keeps only the ticks whose line and quantity are still there', () => {
	const raw = packToReadyTicks('2026-11-23', '2026-11-29', ['total|3|120', '2026-11-23|3|120']);
	expect(currentToReadyTicks(raw, weekReport)).toEqual(['total|3|120', '2026-11-23|3|120']);
	const changed = { ...weekReport, totals: [{ key: '3', qty: 90 }] };
	expect(currentToReadyTicks(raw, changed)).toEqual(['2026-11-23|3|120']);
});

test('Alistar ticks cannot come back after the range changed and changed back', () => {
	const stored = packToReadyTicks('2026-11-23', '2026-11-29', ['total|3|120']);
	const nextWeek = { ...weekReport, from: '2026-11-30', to: '2026-12-06' };
	const onNextWeek = currentToReadyTicks(stored, nextWeek);
	expect(onNextWeek).toEqual([]);
	const afterVisit = packToReadyTicks(nextWeek.from, nextWeek.to, onNextWeek);
	expect(currentToReadyTicks(afterVisit, weekReport)).toEqual([]);
});
