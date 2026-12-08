import { z } from 'zod';
import { addDays, getTodaysDate, getWeekStart } from '$lib/datetime';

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

// SQLite's lower() only knows ASCII, so the accented letters and tildes are swapped first, to match
// what `fold` makes of the typed text. ponytail: these seven letters and their capitals only; a
// stored folded name if names with other accents (ç, à) turn up.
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

export function paginate(
	total: number,
	page: number,
	pageSize: number
): { page: number; pageCount: number; offset: number } {
	const pageCount = Math.max(1, Math.ceil(total / pageSize));
	const clamped = Math.min(page, pageCount);
	return { page: clamped, pageCount, offset: (clamped - 1) * pageSize };
}
