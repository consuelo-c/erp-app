import { z } from 'zod';
import type { Actor } from './actor';

type ColumnValue = string | number | null;
export type Row = Record<string, ColumnValue>;

export const eventFieldsSchema = z.record(z.string(), z.union([z.string(), z.number(), z.null()]));

type AuditedWrite = { table: string; entityType: string; actor: Actor };

const IDENTIFIER = /^[a-z_]+$/;

function assertIdentifiers(names: string[]): void {
	const invalid = names.find((name) => !IDENTIFIER.test(name));
	if (undefined !== invalid) {
		throw new Error(`Invalid SQL identifier: ${invalid}`);
	}
}

export function nowInSeconds(): number {
	return Math.floor(Date.now() / 1000);
}

function toEventJson(fields: Row | null): string | null {
	return null === fields ? null : JSON.stringify(eventFieldsSchema.parse(fields));
}

type Computed = Record<string, { sql: string; params: ColumnValue[]; isLogged?: boolean }>;

type EventRow = {
	entityType: string;
	action: string;
	actor: Actor;
	before: Row | null;
	after: Row;
	computed?: Computed;
	now: number;
	entityId: number | null | 'NEW_ROW';
	entityKey?: string;
	reason?: string;
};

function entityOf(id: number | string) {
	return 'string' === typeof id ? { entityId: null, entityKey: id } : { entityId: id };
}

function afterSql(computed: Computed = {}): { sql: string; params: ColumnValue[] } {
	const logged = Object.entries(computed).filter(([, column]) => column.isLogged);
	if (0 === logged.length) {
		return { sql: '?', params: [] };
	}
	const pairs = logged.map(([column, { sql }]) => `'${column}', (${sql})`);
	return {
		sql: `json_patch(?, json_object(${pairs.join(', ')}))`,
		params: logged.flatMap(([, { params }]) => params)
	};
}

function eventStatement(db: D1Database, event: EventRow) {
	const isNewRow = 'NEW_ROW' === event.entityId;
	const entityIdSql = isNewRow ? 'last_insert_rowid()' : '?';
	const entityId = isNewRow ? [] : [event.entityId];
	const after = afterSql(event.computed);
	return db
		.prepare(
			`insert into events (entity_type, entity_id, entity_key, action, actor_username, actor_kind, before, after, reason, created_at) values (?, ${entityIdSql}, ?, ?, ?, ?, ?, ${after.sql}, ?, ?)`
		)
		.bind(
			event.entityType,
			...entityId,
			event.entityKey ?? null,
			event.action,
			event.actor.username,
			event.actor.kind,
			toEventJson(event.before),
			toEventJson(event.after),
			...after.params,
			event.reason ?? null,
			event.now
		);
}

function insertStatement(
	db: D1Database,
	{ table, row, computed }: { table: string; row: Row; computed: Computed }
): D1PreparedStatement {
	const subqueries = Object.values(computed);
	const columns = [...Object.keys(row), ...Object.keys(computed)];
	assertIdentifiers([table, ...columns]);
	const values = [...Object.keys(row).map(() => '?'), ...subqueries.map(({ sql }) => `(${sql})`)];
	return db
		.prepare(`insert into ${table} (${columns.join(', ')}) values (${values.join(', ')})`)
		.bind(...Object.values(row), ...subqueries.flatMap(({ params }) => params));
}

export function auditedInsert(
	db: D1Database,
	write: AuditedWrite & { values: Row; unlogged?: Row; logged?: Row; computed?: Computed }
): D1PreparedStatement[] {
	const now = nowInSeconds();
	const row = {
		...write.values,
		...write.unlogged,
		created_at: now,
		created_by: write.actor.username,
		updated_at: now,
		updated_by: write.actor.username
	};
	const insert = insertStatement(db, { table: write.table, row, computed: write.computed ?? {} });
	const event = {
		...write,
		action: 'CREATED',
		before: null,
		after: { ...write.values, ...write.logged },
		now,
		entityId: 'NEW_ROW' as const
	};
	return [insert, eventStatement(db, event)];
}

export function diffFields(current: Row, changes: Row): { before: Row; after: Row } {
	const changed = Object.keys(changes).filter((column) => changes[column] !== current[column]);
	return {
		before: Object.fromEntries(changed.map((column) => [column, current[column] ?? null])),
		after: Object.fromEntries(changed.map((column) => [column, changes[column]]))
	};
}

export type Diff = { before: Row; after: Row };

function isNested(value: unknown): value is object {
	return null !== value && 'object' === typeof value;
}

function parseObject(json: ColumnValue | undefined): Row {
	const object: Record<string, unknown> =
		null === json || undefined === json ? {} : JSON.parse(String(json));
	return Object.fromEntries(
		Object.entries(object).map(([key, value]) => [
			key,
			isNested(value) ? JSON.stringify(value) : (value as ColumnValue)
		])
	);
}

function diffJsonColumn(column: string, before: ColumnValue, after: ColumnValue): Diff {
	const old = parseObject(before);
	const next = parseObject(after);
	const keys = [...new Set([...Object.keys(old), ...Object.keys(next)])].filter(
		(key) => old[key] !== next[key]
	);
	const prefixed = (object: Row) =>
		Object.fromEntries(keys.map((key) => [`${column}.${key}`, object[key] ?? null]));
	return { before: prefixed(old), after: prefixed(next) };
}

function loggedFields(diff: Diff, jsonColumns: readonly string[]): Diff {
	const plain = (row: Row) =>
		Object.fromEntries(Object.entries(row).filter(([column]) => !jsonColumns.includes(column)));
	const expanded = jsonColumns
		.filter((column) => column in diff.after)
		.map((column) => diffJsonColumn(column, diff.before[column], diff.after[column]));
	return {
		before: Object.assign(plain(diff.before), ...expanded.map((keys) => keys.before)),
		after: Object.assign(plain(diff.after), ...expanded.map((keys) => keys.after))
	};
}

type EditedEvent = Omit<AuditedWrite, 'table'> & { id: number | string } & Diff;

export function editedEvent(db: D1Database, event: EditedEvent): D1PreparedStatement {
	return eventStatement(db, {
		...event,
		action: 'EDITED',
		now: nowInSeconds(),
		...entityOf(event.id)
	});
}

type UpdateRow = AuditedWrite & {
	id: number | string;
	idColumn?: string;
	columns: Row;
	computed: Computed;
	now: number;
};

function updateStatement(db: D1Database, write: UpdateRow): D1PreparedStatement {
	const idColumn = write.idColumn ?? 'id';
	const subqueries = Object.values(write.computed);
	assertIdentifiers([
		write.table,
		idColumn,
		...Object.keys(write.columns),
		...Object.keys(write.computed)
	]);
	const assignments = [
		...[...Object.keys(write.columns), 'updated_at', 'updated_by'].map((column) => `${column} = ?`),
		...Object.entries(write.computed).map(([column, { sql }]) => `${column} = (${sql})`)
	];
	return db
		.prepare(`update ${write.table} set ${assignments.join(', ')} where ${idColumn} = ?`)
		.bind(
			...Object.values(write.columns),
			write.now,
			write.actor.username,
			...subqueries.flatMap(({ params }) => params),
			write.id
		);
}

function loggedComputedBefore(current: Row, computed: Computed): Row {
	const logged = Object.keys(computed).filter((column) => computed[column].isLogged);
	return Object.fromEntries(logged.map((column) => [column, current[column] ?? null]));
}

type AuditedEdit = AuditedWrite & {
	id: number | string;
	idColumn?: string;
	current: Row;
	changes: Row;
	unlogged?: Row;
	logged?: Diff;
	jsonColumns?: readonly string[];
	computed?: Computed;
	action?: string;
	reason?: string;
};

export function auditedUpdate(db: D1Database, write: AuditedEdit): D1PreparedStatement[] {
	const diff = diffFields(write.current, write.changes);
	const columns = { ...diff.after, ...write.unlogged };
	const computed = write.computed ?? {};
	const logged = write.logged ?? { before: {}, after: {} };
	const changeCount = [columns, computed, logged.after].flatMap(Object.keys).length;
	if (0 === changeCount) {
		return [];
	}
	const now = nowInSeconds();
	const update = updateStatement(db, { ...write, columns, computed, now });
	const fields = loggedFields(diff, write.jsonColumns ?? []);
	const event = {
		...write,
		action: write.action ?? 'EDITED',
		before: {
			...fields.before,
			...loggedComputedBefore(write.current, computed),
			...logged.before
		},
		after: { ...fields.after, ...logged.after },
		now,
		...entityOf(write.id)
	};
	return [update, eventStatement(db, event)];
}
