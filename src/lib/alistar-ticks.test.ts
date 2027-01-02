import { expect, test } from 'vitest';
import {
	dayProgress,
	isDayTicked,
	isTotalTicked,
	keepCurrentTicks,
	toggleDay,
	toggleTotal,
	totalsProgress,
	type TickReport
} from './alistar-ticks.ts';

const report: TickReport = {
	totals: [
		{ key: '3', qty: 120 },
		{ key: '7', qty: 12 }
	],
	days: [
		{
			date: '2026-12-04',
			products: [
				{ key: '3', qty: 70 },
				{ key: '7', qty: 5 }
			]
		},
		{
			date: '2026-12-05',
			products: [
				{ key: '3', qty: 50 },
				{ key: '7', qty: 7 }
			]
		}
	]
};

const none = new Set<string>();

test('ticking a total ticks that product on every day, and only that product', () => {
	const ticks = toggleTotal(none, report, '3');
	expect(isTotalTicked(ticks, report, '3')).toBe(true);
	expect(isDayTicked(ticks, '2026-12-04', { key: '3', qty: 70 })).toBe(true);
	expect(isDayTicked(ticks, '2026-12-05', { key: '3', qty: 50 })).toBe(true);
	expect(isTotalTicked(ticks, report, '7')).toBe(false);
	expect(isDayTicked(ticks, '2026-12-04', { key: '7', qty: 5 })).toBe(false);
});

test('ticking a day ticks only that day and clears its total’s own tick', () => {
	const all = toggleTotal(none, report, '3');
	const unticked = toggleDay(all, report, { date: '2026-12-04', key: '3' });
	expect(isDayTicked(unticked, '2026-12-04', { key: '3', qty: 70 })).toBe(false);
	expect(isDayTicked(unticked, '2026-12-05', { key: '3', qty: 50 })).toBe(true);
	expect(isTotalTicked(unticked, report, '3')).toBe(false);
	const one = toggleDay(none, report, { date: '2026-12-05', key: '7' });
	expect(isDayTicked(one, '2026-12-05', { key: '7', qty: 7 })).toBe(true);
	expect(isDayTicked(one, '2026-12-04', { key: '7', qty: 5 })).toBe(false);
	expect(isTotalTicked(one, report, '7')).toBe(false);
});

test('a total shows as ticked when every one of its days is ticked', () => {
	const first = toggleDay(none, report, { date: '2026-12-04', key: '7' });
	const both = toggleDay(first, report, { date: '2026-12-05', key: '7' });
	expect(isTotalTicked(first, report, '7')).toBe(false);
	expect(isTotalTicked(both, report, '7')).toBe(true);
});

test('unticking a total unticks that product on every day', () => {
	const both = toggleDay(toggleDay(none, report, { date: '2026-12-04', key: '7' }), report, {
		date: '2026-12-05',
		key: '7'
	});
	const cleared = toggleTotal(both, report, '7');
	expect(isTotalTicked(cleared, report, '7')).toBe(false);
	expect(isDayTicked(cleared, '2026-12-04', { key: '7', qty: 5 })).toBe(false);
	expect(isDayTicked(cleared, '2026-12-05', { key: '7', qty: 7 })).toBe(false);
	expect(cleared.size).toBe(0);
});

test('the counts include every line of the report, hidden or not', () => {
	expect(totalsProgress(none, report)).toEqual({ done: 0, all: 2 });
	expect(dayProgress(none, report)).toEqual({ done: 0, all: 4 });
	const ticks = toggleTotal(none, report, '3');
	expect(totalsProgress(ticks, report)).toEqual({ done: 1, all: 2 });
	expect(dayProgress(ticks, report)).toEqual({ done: 2, all: 4 });
});

test('a line whose quantity changed loses its tick, the others keep theirs', () => {
	const ticks = toggleTotal(toggleTotal(none, report, '3'), report, '7');
	const changed: TickReport = structuredClone(report);
	changed.days[0].products[0].qty = 71;
	changed.totals[0].qty = 121;
	const kept = keepCurrentTicks(ticks, changed);
	expect(isDayTicked(kept, '2026-12-04', { key: '3', qty: 71 })).toBe(false);
	expect(isDayTicked(kept, '2026-12-05', { key: '3', qty: 50 })).toBe(true);
	expect(isTotalTicked(kept, changed, '3')).toBe(false);
	expect(isTotalTicked(kept, changed, '7')).toBe(true);
});

test('ticking drops the ticks of lines that no longer exist', () => {
	const stale = new Set(['2026-12-01|9|4', 'total|9|4']);
	const ticks = toggleDay(stale, report, { date: '2026-12-04', key: '7' });
	expect([...ticks]).toEqual(['2026-12-04|7|5']);
});
