// Prints a Mermaid erDiagram of the tables, built by applying migrations/ to an in-memory SQLite.
import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

const db = new DatabaseSync(':memory:');
for (const file of readdirSync('migrations')
	.filter((name) => name.endsWith('.sql'))
	.sort()) {
	db.exec(readFileSync(`migrations/${file}`, 'utf8'));
}

const tables = db
	.prepare(
		"select name from sqlite_master where type = 'table' and name not glob 'sqlite_*' order by name"
	)
	.all()
	.map((row) => row.name);
const foreignKeys = (table) =>
	new Set(
		db
			.prepare(`pragma foreign_key_list(${table})`)
			.all()
			.map((row) => row.from)
	);

function keyOf(table, column) {
	if (column.pk) {
		return 'PK';
	}
	return foreignKeys(table).has(column.name) ? 'FK' : '';
}

const lines = ['erDiagram'];
for (const table of tables) {
	lines.push(`  ${table} {`);
	for (const column of db.prepare(`pragma table_info(${table})`).all()) {
		const type = (column.type || 'text').toLowerCase();
		lines.push(`    ${type} ${column.name} ${keyOf(table, column)}`.trimEnd());
	}
	lines.push('  }');
}
for (const table of tables) {
	for (const key of db.prepare(`pragma foreign_key_list(${table})`).all()) {
		lines.push(`  ${key.table} ||--o{ ${table} : "${key.from}"`);
	}
}
console.log(lines.join('\n'));
