import { z } from 'zod';
import { addDays, getTodaysDate, getWeekStart } from '#lib/datetime.ts';
import { SORT_DIRECTIONS, type SortDirection } from '#lib/list-sort.ts';

export const IN_IDS_SQL = 'in (select value from json_each(?))';

export function optional<T extends z.ZodType>(schema: T) {
	return z
		.preprocess((value) => ('' === value || null === value ? undefined : value), schema.optional())
		.catch(undefined);
}

export function sortFields<const Column extends string>(columns: readonly [Column, ...Column[]]) {
	return {
		sort: optional(z.enum(columns)),
		direction: optional(z.enum(SORT_DIRECTIONS))
	};
}

export function orderBySql<Column extends string>(
	filters: { sort?: Column; direction?: SortDirection },
	sorts: { columns: Record<Column, string>; latestFirst: Column; idSql: string }
): string {
	const column = sorts.columns[filters.sort ?? sorts.latestFirst];
	const direction = undefined === filters.sort ? 'desc' : (filters.direction ?? 'asc');
	return `${column} ${direction}, ${sorts.idSql} ${direction}`;
}

export function withThisWeek(input: unknown): Record<string, unknown> {
	const given = (input ?? {}) as Record<string, unknown>;
	const week = getThisWeek();
	return { ...given, from: given.from ?? week.from, to: given.to ?? week.to };
}

export function getThisWeek(): { from: string; to: string } {
	const monday = getWeekStart(getTodaysDate());
	return { from: monday, to: addDays(monday, 6) };
}

export const searchTextSchema = z
	.string()
	.transform((typed) => typed.trim().replace(/\s+/g, ' '))
	.pipe(z.string().min(1));

export function containing(text: string): string {
	return `%${text.replace(/[\\%_]/g, '\\$&')}%`;
}

const FOLDED_LETTERS = [
	'áa',
	'ée',
	'íi',
	'óo',
	'úu',
	'üu',
	'ñn',
	'ÁA',
	'ÉE',
	'ÍI',
	'ÓO',
	'ÚU',
	'ÜU',
	'ÑN'
];

export function foldedSql(column: string): string {
	return `lower(${FOLDED_LETTERS.reduce(
		(sql, [letter, plain]) => `replace(${sql}, '${letter}', '${plain}')`,
		column
	)})`;
}

export type Clause = { sql: string; params: (string | number)[] };

function readTypedNumber(search: string): { id: number; hasHash: boolean } | null {
	const [, hash, digits] = search.match(/^(#?)(\d+)$/) ?? [];
	const id = Number(digits);
	return undefined === digits || !Number.isSafeInteger(id) ? null : { id, hasHash: '#' === hash };
}

export function listWhere(
	clauses: Clause[],
	search: { text: string | undefined; clause: Clause | null; idSql: string }
): { where: string; params: Clause['params'] } {
	const all = null === search.clause ? clauses : [...clauses, search.clause];
	const conjunction = all.map((clause) => `(${clause.sql})`).join(' and ') || '1';
	const params = all.flatMap((clause) => clause.params);
	const typed = undefined === search.text ? null : readTypedNumber(search.text);
	if (null === typed) {
		return { where: conjunction, params };
	}
	const byNumber = `${search.idSql} = ?`;
	const isNumberOnly = typed.hasHash || null === search.clause;
	return isNumberOnly
		? { where: byNumber, params: [typed.id] }
		: { where: `(${byNumber}) or (${conjunction})`, params: [typed.id, ...params] };
}

export const PAGE_SIZE = 50;

export function pageOfList<T>(
	items: T[],
	page: number
): { items: T[]; total: number; page: number; pageCount: number } {
	const { page: clamped, pageCount, offset } = paginate(items.length, page, PAGE_SIZE);
	return {
		items: items.slice(offset, offset + PAGE_SIZE),
		total: items.length,
		page: clamped,
		pageCount
	};
}

export function paginate(
	total: number,
	page: number,
	pageSize: number
): { page: number; pageCount: number; offset: number } {
	const pageCount = Math.max(1, Math.ceil(total / pageSize));
	const clamped = Math.min(page, pageCount);
	return { page: clamped, pageCount, offset: (clamped - 1) * pageSize };
}
