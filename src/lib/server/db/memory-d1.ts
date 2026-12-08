import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';

function statement(database: DatabaseSync, sql: string, params: SQLInputValue[] = []) {
	return {
		bind: (...values: SQLInputValue[]) => statement(database, sql, values),
		first: async () => database.prepare(sql).get(...params) ?? null,
		all: async () => ({ results: database.prepare(sql).all(...params) }),
		run: async () => database.prepare(sql).run(...params)
	};
}

export function createMemoryD1({ before }: { before?: string } = {}): {
	db: D1Database;
	database: DatabaseSync;
} {
	const database = new DatabaseSync(':memory:');
	const files = readdirSync('migrations')
		.filter((file) => file.endsWith('.sql'))
		.filter((file) => undefined === before || file < before)
		.sort();
	for (const file of files) {
		database.exec(readFileSync(`migrations/${file}`, 'utf8'));
	}
	const batch = async (statements: ReturnType<typeof statement>[]) => {
		database.exec('begin');
		try {
			const results = [];
			for (const each of statements) {
				const { lastInsertRowid } = await each.run();
				results.push({ meta: { last_row_id: Number(lastInsertRowid) } });
			}
			database.exec('commit');
			return results;
		} catch (error) {
			database.exec('rollback');
			throw error;
		}
	};
	const db = { prepare: (sql: string) => statement(database, sql), batch };
	return { db: db as unknown as D1Database, database };
}

export async function countStatements(
	db: D1Database,
	read: () => Promise<unknown>
): Promise<number> {
	const prepare = db.prepare;
	let count = 0;
	db.prepare = (sql: string) => {
		count += 1;
		return prepare.call(db, sql);
	};
	try {
		await read();
	} finally {
		db.prepare = prepare;
	}
	return count;
}
