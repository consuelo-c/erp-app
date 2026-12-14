import { expect, test } from 'vitest';
import { findVacationSeason, nextVacationSeason, type VacationSeason } from './vacation-seasons';

const season: VacationSeason = { from: '2026-12-23', to: '2027-01-18' };
const other: VacationSeason = { from: '2027-03-01', to: '2027-03-05' };

test('a season holds its first and last day, not the day after', () => {
	expect(findVacationSeason('2026-12-22', [season])).toBeNull();
	expect(findVacationSeason('2026-12-23', [season])).toBe(season);
	expect(findVacationSeason('2027-01-18', [season])).toBe(season);
	expect(findVacationSeason('2027-01-19', [season])).toBeNull();
});

test('finds the season among several, and none in an empty list', () => {
	expect(findVacationSeason('2027-03-02', [season, other])).toBe(other);
	expect(findVacationSeason('2027-03-02', [])).toBeNull();
});

test('the prefill of an empty list is the coming 23 December', () => {
	expect(nextVacationSeason([], '2026-06-10')).toEqual({ from: '2026-12-23', to: '2027-01-18' });
	expect(nextVacationSeason([], '2026-12-23')).toEqual({ from: '2026-12-23', to: '2027-01-18' });
	expect(nextVacationSeason([], '2026-12-24')).toEqual({ from: '2027-12-23', to: '2028-01-17' });
});

test('the prefill of a list of past seasons is the coming season', () => {
	expect(nextVacationSeason([season], '2027-02-01')).toEqual({
		from: '2027-12-23',
		to: '2028-01-17'
	});
	expect(nextVacationSeason([season], '2027-02-01')).toEqual(nextVacationSeason([], '2027-02-01'));
});

test('the prefill follows the year after the last range, wherever it sits in the list', () => {
	expect(nextVacationSeason([season], '2026-06-10')).toEqual({
		from: '2027-12-23',
		to: '2028-01-17'
	});
	const next = { from: '2027-12-23', to: '2028-01-17' };
	expect(nextVacationSeason([next, season], '2026-06-10')).toEqual({
		from: '2028-12-23',
		to: '2029-01-15'
	});
});

test('the third Monday of January across years', () => {
	const third = (year: number) => nextVacationSeason([], `${year}-06-01`).to;
	expect(third(2024)).toBe('2025-01-20');
	expect(third(2025)).toBe('2026-01-19');
	expect(third(2026)).toBe('2027-01-18');
	expect(third(2027)).toBe('2028-01-17');
	expect(third(2029)).toBe('2030-01-21');
	expect(third(2030)).toBe('2031-01-20');
});
