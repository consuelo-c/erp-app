import { z } from 'zod';
import { addDays, getTodaysDate, getWeekStart } from '$lib/datetime';

export const IN_IDS_SQL = 'in (select value from json_each(?))';

export function optional<T extends z.ZodType>(schema: T) {
	return z
		.preprocess((value) => ('' === value || null === value ? undefined : value), schema.optional())
		.catch(undefined);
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

export function listWhere(
	clauses: Clause[],
	documentNumber: Clause | null
): { where: string; params: Clause['params'] } {
	const conjunction = clauses.map((clause) => `(${clause.sql})`).join(' and ') || '1';
	const params = clauses.flatMap((clause) => clause.params);
	return null === documentNumber
		? { where: conjunction, params }
		: {
				where: `(${documentNumber.sql}) or (${conjunction})`,
				params: [...documentNumber.params, ...params]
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
