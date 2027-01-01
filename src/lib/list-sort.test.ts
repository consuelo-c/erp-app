import { expect, test } from 'vitest';
import { getActiveSort, getAriaSort, getSortHref } from './list-sort';

test('with no sort chosen, the date column is the active one, latest first', () => {
	expect(getActiveSort({})).toEqual({ column: 'date', direction: 'desc' });
	expect(getActiveSort({}, 'id')).toEqual({ column: 'id', direction: 'desc' });
	expect(getActiveSort({ sort: 'id' })).toEqual({ column: 'id', direction: 'asc' });
	expect(getActiveSort({ sort: 'status', direction: 'desc' })).toEqual({
		column: 'status',
		direction: 'desc'
	});
});

test('a header link keeps the other params, sorts ascending first and drops the page', () => {
	const params = new URLSearchParams('texto=postobon&desde=&hasta=&pagina=3');
	const href = getSortHref(params, 'id', { column: 'date', direction: 'desc' });
	expect(new URLSearchParams(href.slice(1))).toEqual(
		new URLSearchParams('texto=postobon&desde=&hasta=&orden=id&dir=asc')
	);
});

test("the active header's link flips its direction", () => {
	const params = new URLSearchParams('orden=id&dir=asc');
	expect(getSortHref(params, 'id', { column: 'id', direction: 'asc' })).toBe('?orden=id&dir=desc');
	expect(getSortHref(params, 'date', { column: 'date', direction: 'desc' })).toBe(
		'?orden=date&dir=asc'
	);
	expect(getSortHref(new URLSearchParams(), 'id', { column: 'id', direction: 'desc' })).toBe(
		'?orden=id&dir=asc'
	);
});

test('only the active header carries aria-sort', () => {
	const active = { column: 'id', direction: 'desc' } as const;
	expect(getAriaSort('id', active)).toBe('descending');
	expect(getAriaSort('id', { column: 'id', direction: 'asc' })).toBe('ascending');
	expect(getAriaSort('date', active)).toBeUndefined();
});
