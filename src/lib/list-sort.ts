export const SORT_DIRECTIONS = ['asc', 'desc'] as const;

export type SortDirection = (typeof SORT_DIRECTIONS)[number];

export type ActiveSort = { column: string; direction: SortDirection };

export const SORT_PARAM = 'orden';

export const DIRECTION_PARAM = 'dir';

const LATEST_FIRST: ActiveSort = { column: 'date', direction: 'desc' };

export function getActiveSort(
	filters: { sort?: string; direction?: SortDirection },
	latestFirst = LATEST_FIRST.column
): ActiveSort {
	return undefined === filters.sort
		? { column: latestFirst, direction: 'desc' }
		: { column: filters.sort, direction: filters.direction ?? 'asc' };
}

function isActiveAscending(column: string, active: ActiveSort): boolean {
	return column === active.column && 'asc' === active.direction;
}

export function getSortHref(
	params: Iterable<[string, string]>,
	column: string,
	active: ActiveSort
): string {
	const kept = [...params].filter(
		([name]) => !['pagina', SORT_PARAM, DIRECTION_PARAM].includes(name)
	);
	const direction = isActiveAscending(column, active) ? 'desc' : 'asc';
	const sorted = [
		[SORT_PARAM, column],
		[DIRECTION_PARAM, direction]
	];
	return `?${new URLSearchParams([...kept, ...sorted])}`;
}

export function getAriaSort(
	column: string,
	active: ActiveSort
): 'ascending' | 'descending' | undefined {
	if (column !== active.column) {
		return undefined;
	}
	return 'asc' === active.direction ? 'ascending' : 'descending';
}

export function getSortParameters(filters: {
	sort?: string;
	direction?: SortDirection;
}): Record<string, string | undefined> {
	return { [SORT_PARAM]: filters.sort, [DIRECTION_PARAM]: filters.direction };
}
