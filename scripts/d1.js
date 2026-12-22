import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

export const LOCAL_DIRECTORY = '.cloudflare/state/v3/d1/miniflare-D1DatabaseObject';
const USAGE = 'Usage: node scripts/d1.js <subcommand> (--local | --remote) [cf d1 flags]';

/** `cf d1` arguments with the database ID after the subcommand; the target must be explicit. */
export function d1Arguments(id, flags) {
	const targets = flags.filter((argument) => '--local' === argument || '--remote' === argument);
	if (1 !== targets.length) {
		throw new Error(`Pass exactly one of --local or --remote. ${USAGE}`);
	}
	const firstFlag = flags.findIndex((argument) => argument.startsWith('--'));
	const split = -1 === firstFlag ? flags.length : firstFlag;
	const subcommand = flags.slice(0, split);
	if (0 === subcommand.length) {
		throw new Error(`Missing subcommand. ${USAGE}`);
	}
	// cf runs against the remote database unless it gets --local.
	const rest = flags.slice(split).filter((argument) => '--remote' !== argument);
	return ['cf', 'd1', ...subcommand, id, ...rest];
}

export function findLocalDatabase(directory) {
	const files = existsSync(directory)
		? readdirSync(directory).filter(
				(file) => file.endsWith('.sqlite') && 'metadata.sqlite' !== file
			)
		: [];
	if (0 === files.length) {
		throw new Error(`No local database in ${directory}: run npm run db:migrate first.`);
	}
	if (files.length > 1) {
		throw new Error(`Found more than one local database in ${directory}: ${files.join(', ')}.`);
	}
	return join(directory, files[0]);
}

export function runLocalQuery(directory, flags) {
	const sqlIndex = flags.indexOf('--sql');
	const fileIndex = flags.indexOf('--sql:file');
	const sql = -1 !== fileIndex ? readFileSync(flags[fileIndex + 1], 'utf8') : flags[sqlIndex + 1];
	if (undefined === sql) {
		throw new Error(`Pass --sql <sql> or --sql:file <path>. ${USAGE}`);
	}
	const database = new DatabaseSync(findLocalDatabase(directory));
	try {
		return executeSql(database, sql);
	} finally {
		database.close();
	}
}

function executeSql(database, sql) {
	const single = sql.trim().replace(/;$/, '');
	const statement = single.includes(';') ? null : database.prepare(single);
	if (statement && statement.columns().length > 0) {
		return statement.all();
	}
	database.exec(sql);
	return [];
}

function printRows(rows) {
	if (rows.length > 0) {
		console.log(JSON.stringify(rows, null, 2));
	}
}

function isLocalQuery(flags) {
	return 'query' === flags[0] && flags.includes('--local');
}

async function main() {
	try {
		const flags = process.argv.slice(2);
		if (isLocalQuery(flags)) {
			printRows(runLocalQuery(LOCAL_DIRECTORY, flags));
			return;
		}
		const { default: config } = await import('../cloudflare.config.ts');
		execFileSync('npx', d1Arguments(config.worker.env.DB.id, flags), { stdio: 'inherit' });
	} catch (error) {
		console.error(error.message);
		process.exit(error.status ?? 2);
	}
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
	await main();
}
