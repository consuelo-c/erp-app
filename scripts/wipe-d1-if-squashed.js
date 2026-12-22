import { execFileSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { LOCAL_DIRECTORY, runLocalQuery } from './d1.js';

const USAGE = 'Usage: node scripts/wipe-d1-if-squashed.js --remote | --local [--yes]';
const LIST_OBJECTS_SQL =
	"select type, name from sqlite_master where type in ('table', 'view') and name not glob 'sqlite_*' and name not glob '_cf_*'";

export function resolveMigrationDrift(applied, files, orderCount) {
	const isPrefix = applied.every((name, i) => name === files[i]);
	if (isPrefix) {
		return 'none';
	}
	return orderCount > 0 ? 'refuse' : 'wipe';
}

function describeDatabase(database) {
	return `${database.name} (${database.target.slice(2)})`;
}

export function executeArguments(database, sql) {
	const local = '--local' === database.target ? ['--local'] : [];
	return ['cf', 'd1', 'query', database.id, '--sql', sql, ...local];
}

function executeSql(database, sql) {
	if ('--local' === database.target) {
		return runLocalQuery(LOCAL_DIRECTORY, ['--sql', sql]);
	}
	const output = execFileSync('npx', executeArguments(database, sql), { encoding: 'utf8' });
	return JSON.parse(output)[0].results;
}

function printQuery(database, sql) {
	if ('--local' === database.target) {
		console.log(JSON.stringify(executeSql(database, sql), null, 2));
		return;
	}
	execFileSync('npx', executeArguments(database, sql), { stdio: 'inherit' });
}

function parseOptions() {
	const { values } = parseArgs({
		options: {
			remote: { type: 'boolean' },
			local: { type: 'boolean' },
			yes: { type: 'boolean' }
		}
	});
	if (values.remote === values.local) {
		console.error(USAGE);
		process.exit(2);
	}
	return { target: values.remote ? '--remote' : '--local', skipConfirmation: Boolean(values.yes) };
}

async function readDatabase() {
	const { default: config } = await import('../cloudflare.config.ts');
	const { id, name } = config.worker.env.DB;
	return { id, name };
}

function readMigrationFiles() {
	return readdirSync('migrations')
		.filter((file) => file.endsWith('.sql'))
		.sort();
}

function inspectDatabase(database) {
	const objects = executeSql(database, LIST_OBJECTS_SQL);
	const names = new Set(objects.map((object) => object.name));
	const applied = names.has('d1_migrations')
		? executeSql(database, 'select name from d1_migrations order by id').map((row) => row.name)
		: [];
	const orderCount = names.has('orders')
		? executeSql(database, 'select count(*) as count from orders')[0].count
		: null;
	return { objects, applied, orderCount };
}

function printState(applied, files, orderCount) {
	console.log(`Applied in D1:    ${applied.join(', ') || '(none)'}`);
	console.log(`In migrations/:   ${files.join(', ') || '(none)'}`);
	console.log(`Rows in orders:   ${orderCount ?? '(no table)'}`);
}

function refuseWipe(database) {
	console.error('Applied migrations no longer match migrations/, but `orders` has rows:');
	printQuery(database, 'select id, created_at from orders');
	console.error(
		'Refusing to wipe. If, and only if, these are test rows: run `delete from orders` and re-run.'
	);
	process.exit(1);
}

async function confirmWipe(database) {
	if (!process.stdin.isTTY) {
		return false;
	}
	const prompt = createInterface({ input: process.stdin, output: process.stdout });
	const answer = await prompt.question(`Drop every table in ${describeDatabase(database)}? [y/N] `);
	prompt.close();
	return 'y' === answer.trim().toLowerCase();
}

function dropObjects(database, objects) {
	const drops = objects.map((object) => `drop ${object.type} if exists "${object.name}"`);
	executeSql(database, ['pragma defer_foreign_keys = on', ...drops].join('; '));
}

async function wipe(database, objects, skipConfirmation) {
	const names = objects.map((object) => object.name);
	console.log('Applied migrations no longer match migrations/ and `orders` is empty.');
	console.log(`Will drop from ${describeDatabase(database)}: ${names.join(', ')}`);
	const isConfirmed = skipConfirmation || (await confirmWipe(database));
	if (!isConfirmed) {
		console.error('Not confirmed: nothing was dropped. Pass --yes to skip the question.');
		process.exit(1);
	}
	dropObjects(database, objects);
	console.log(`Wiped ${database.name}. The next \`cf d1 migrations apply\` starts from scratch.`);
}

async function main() {
	const { target, skipConfirmation } = parseOptions();
	const database = { ...(await readDatabase()), target };
	console.log(`Checking ${describeDatabase(database)} against migrations/.`);

	const { objects, applied, orderCount } = inspectDatabase(database);
	const files = readMigrationFiles();
	printState(applied, files, orderCount);

	const drift = resolveMigrationDrift(applied, files, orderCount ?? 0);
	if ('none' === drift) {
		console.log('Applied migrations match migrations/: nothing to wipe.');
		return;
	}
	if ('refuse' === drift) {
		refuseWipe(database);
		return;
	}
	await wipe(database, objects, skipConfirmation);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
	await main();
}
