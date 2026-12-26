import { afterEach, expect, test, vi } from 'vitest';
import {
	accountingSince,
	getLastOpenDay,
	isInAccounting,
	previewAccounting
} from './receivable-freeze';

afterEach(() => {
	vi.useRealTimers();
});

test('any day of December 2026 with day 10 stays open through 10 January 2027', () => {
	for (const day of ['2026-12-01', '2026-12-15', '2026-12-31']) {
		expect(getLastOpenDay(day, 10)).toBe('2027-01-10');
	}
});

test('month ends: the 31st and the 29th of February land in the next month', () => {
	expect(getLastOpenDay('2026-01-31', 10)).toBe('2026-02-10');
	expect(getLastOpenDay('2028-02-29', 10)).toBe('2028-03-10');
	expect(getLastOpenDay('2026-03-31', 10)).toBe('2026-04-10');
	expect(getLastOpenDay('2026-10-31', 10)).toBe('2026-11-10');
});

test('day 28 exists in every month, February included', () => {
	expect(getLastOpenDay('2026-01-05', 28)).toBe('2026-02-28');
	expect(getLastOpenDay('2027-01-31', 28)).toBe('2027-02-28');
	expect(getLastOpenDay('2026-12-31', 28)).toBe('2027-01-28');
});

test('day 1 is padded', () => {
	expect(getLastOpenDay('2026-06-20', 1)).toBe('2026-07-01');
});

test("it is in accounting only when Bogotá's today is later than the last open day", () => {
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime(new Date('2027-01-10T15:00:00Z'));
	expect(isInAccounting('2027-01-10')).toBe(false);
	vi.setSystemTime(new Date('2027-01-11T04:59:00Z'));
	expect(isInAccounting('2027-01-10')).toBe(false);
	vi.setSystemTime(new Date('2027-01-11T05:00:00Z'));
	expect(isInAccounting('2027-01-10')).toBe(true);
});

test('the preview serves the latest event and counts from the day after the last open day', () => {
	expect(previewAccounting(['2026-12-20', '2026-12-26', '2026-12-01'], 10)).toEqual({
		serviceDate: '2026-12-26',
		accountingFrom: '2027-01-11'
	});
});

test('ticking a later event moves the preview into the next month', () => {
	expect(previewAccounting(['2026-12-26'], 10)?.accountingFrom).toBe('2027-01-11');
	expect(previewAccounting(['2026-12-26', '2027-01-05'], 10)).toEqual({
		serviceDate: '2027-01-05',
		accountingFrom: '2027-02-11'
	});
});

test('no ticked pedido, no preview', () => {
	expect(previewAccounting([], 10)).toBeNull();
});

test('the accounting date reads «desde el 11 nov», the day after the last open day', () => {
	expect(accountingSince('2026-11-10')).toBe('En contabilidad desde el 11 nov');
});
