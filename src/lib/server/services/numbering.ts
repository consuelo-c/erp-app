import { z } from 'zod';
import { readNextNumber } from '#lib/numbering.ts';
import { POLICIES } from '#lib/roles.ts';
import { requireRole, type Actor } from '../actor';
import { auditedUpdate, editedEvent } from '../audit';
import { invalid, type SaveResult } from '../result';
import { readSettings } from './settings';

const SEQUENCE_TABLES = {
	ORDERS: 'orders',
	QUOTES: 'quotes',
	RECEIVABLES: 'receivables'
} as const;

const RECEIPT_SETTINGS = {
	INFLOW_RECEIPTS: 'CASH_NEXT_INFLOW_RECEIPT',
	OUTFLOW_RECEIPTS: 'CASH_NEXT_OUTFLOW_RECEIPT'
} as const;

type SequenceSeries = keyof typeof SEQUENCE_TABLES;
type ReceiptSeries = keyof typeof RECEIPT_SETTINGS;

export type NumberSeries = SequenceSeries | ReceiptSeries;

export type SeriesNumbers = { last: number; next: number };

export type Numbering = Record<NumberSeries, SeriesNumbers>;

const NUMBERS_SQL = `select
	${Object.entries(SEQUENCE_TABLES)
		.map(
			([series, table]) => `(select coalesce(max(id), 0) from ${table}) as ${series},
	(select coalesce(max(seq), 0) + 1 from sqlite_sequence where name = '${table}') as ${series}_NEXT`
		)
		.join(',\n\t')},
	(select coalesce(max(receipt_number), 0) from cash_movements where (amount > 0) = 1) as INFLOW_RECEIPTS,
	(select coalesce(max(receipt_number), 0) from cash_movements where (amount > 0) = 0) as OUTFLOW_RECEIPTS`;

type NumbersRow = Record<NumberSeries | `${SequenceSeries}_NEXT`, number>;

export async function getNumbering(db: D1Database, actor: Actor | null): Promise<Numbering> {
	requireRole(actor, POLICIES.numbering);
	const [row, settings] = await Promise.all([
		db.prepare(NUMBERS_SQL).first<NumbersRow>(),
		readSettings(db, Object.values(RECEIPT_SETTINGS))
	]);
	const numbers = row!;
	const toNumbers = (last: number, set: number) => ({ last, next: Math.max(last + 1, set) });
	return {
		ORDERS: toNumbers(numbers.ORDERS, numbers.ORDERS_NEXT),
		QUOTES: toNumbers(numbers.QUOTES, numbers.QUOTES_NEXT),
		RECEIVABLES: toNumbers(numbers.RECEIVABLES, numbers.RECEIVABLES_NEXT),
		INFLOW_RECEIPTS: toNumbers(numbers.INFLOW_RECEIPTS, settings.CASH_NEXT_INFLOW_RECEIPT),
		OUTFLOW_RECEIPTS: toNumbers(numbers.OUTFLOW_RECEIPTS, settings.CASH_NEXT_OUTFLOW_RECEIPT)
	};
}

function nextNumberSchema({ last }: SeriesNumbers) {
	const message =
		0 === last
			? 'Escribe un número entero mayor que cero'
			: `Escribe un número entero mayor que ${last}, el último usado`;
	return z
		.string(message)
		.refine((typed) => null !== readNextNumber(typed, last), message)
		.transform(Number)
		.optional();
}

function numberingSchema(current: Numbering) {
	return z.object({
		ORDERS: nextNumberSchema(current.ORDERS),
		QUOTES: nextNumberSchema(current.QUOTES),
		RECEIVABLES: nextNumberSchema(current.RECEIVABLES),
		INFLOW_RECEIPTS: nextNumberSchema(current.INFLOW_RECEIPTS),
		OUTFLOW_RECEIPTS: nextNumberSchema(current.OUTFLOW_RECEIPTS)
	});
}

type SeriesChange = { series: NumberSeries; before: number; after: number };

function sequenceStatements(
	db: D1Database,
	{ series, before, after }: SeriesChange & { series: SequenceSeries },
	actor: Actor
): D1PreparedStatement[] {
	const table = SEQUENCE_TABLES[series];
	const column = `${table}_next_number`;
	return [
		db
			.prepare(
				`insert into sqlite_sequence (name, seq)
				select ?, 0 where not exists (select 1 from sqlite_sequence where name = ?)`
			)
			.bind(table, table),
		db.prepare('update sqlite_sequence set seq = ? where name = ?').bind(after - 1, table),
		editedEvent(db, {
			entityType: 'SETTINGS',
			actor,
			id: `${series}_NEXT_NUMBER`,
			before: { [column]: before },
			after: { [column]: after }
		})
	];
}

function receiptStatements(
	db: D1Database,
	{ series, before, after }: SeriesChange & { series: ReceiptSeries },
	actor: Actor
): D1PreparedStatement[] {
	const column = `${series.toLowerCase()}_next_number`;
	return auditedUpdate(db, {
		table: 'settings',
		entityType: 'SETTINGS',
		actor,
		idColumn: 'key',
		id: RECEIPT_SETTINGS[series],
		current: {},
		changes: {},
		unlogged: { value: String(after) },
		logged: { before: { [column]: before }, after: { [column]: after } }
	});
}

function isReceiptSeries(series: NumberSeries): series is ReceiptSeries {
	return series in RECEIPT_SETTINGS;
}

function changeStatements(db: D1Database, change: SeriesChange, actor: Actor) {
	const { series } = change;
	return isReceiptSeries(series)
		? receiptStatements(db, { ...change, series }, actor)
		: sequenceStatements(db, { ...change, series }, actor);
}

export async function updateNumbering(
	db: D1Database,
	input: unknown,
	actor: Actor | null
): Promise<SaveResult> {
	requireRole(actor, POLICIES.numbering);
	const current = await getNumbering(db, actor);
	const parsed = numberingSchema(current).safeParse(input);
	if (!parsed.success) {
		return invalid(parsed.error);
	}
	const statements = (Object.entries(parsed.data) as [NumberSeries, number][])
		.map(([series, after]) => ({ series, before: current[series].next, after }))
		.filter(({ before, after }) => before !== after)
		.flatMap((change) => changeStatements(db, change, actor));
	if (statements.length > 0) {
		await db.batch(statements);
	}
	return { ok: true };
}
