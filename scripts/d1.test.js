import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { d1Arguments, findLocalDatabase, runLocalQuery } from './d1.js';

describe('the local executor', () => {
	let directory;

	beforeEach(() => {
		directory = mkdtempSync(join(tmpdir(), 'd1-'));
	});

	afterEach(() => {
		rmSync(directory, { recursive: true, force: true });
	});

	function makeDatabase(name) {
		const database = new DatabaseSync(join(directory, name));
		database.exec('create table t (amount integer)');
		database.close();
	}

	test('it finds the one database next to metadata.sqlite', () => {
		makeDatabase('metadata.sqlite');
		makeDatabase('abc.sqlite');
		expect(findLocalDatabase(directory)).toBe(join(directory, 'abc.sqlite'));
	});

	test('it asks for db:migrate when there is no database', () => {
		makeDatabase('metadata.sqlite');
		expect(() => findLocalDatabase(directory)).toThrow(/npm run db:migrate/);
		expect(() => findLocalDatabase(join(directory, 'missing'))).toThrow(/npm run db:migrate/);
	});

	test('it refuses several databases', () => {
		makeDatabase('a.sqlite');
		makeDatabase('b.sqlite');
		expect(() => findLocalDatabase(directory)).toThrow(/more than one/);
	});

	test('it runs a file of statements and a select returns rows', () => {
		makeDatabase('abc.sqlite');
		const file = join(directory, 'in.sql');
		writeFileSync(file, 'insert into t values (1);\ninsert into t values (2);\n');
		expect(runLocalQuery(directory, ['--sql:file', file])).toEqual([]);
		expect(runLocalQuery(directory, ['--sql', 'select amount from t order by amount'])).toEqual([
			{ amount: 1 },
			{ amount: 2 }
		]);
	});
});

test('a local query runs against the UUID and keeps --local', () => {
	expect(d1Arguments('uuid-1', ['query', '--local', '--sql', 'select 1'])).toEqual([
		'cf',
		'd1',
		'query',
		'uuid-1',
		'--local',
		'--sql',
		'select 1'
	]);
});

test('a two-word subcommand takes the UUID after both words', () => {
	expect(d1Arguments('uuid-1', ['migrations', 'apply', '--local'])).toEqual([
		'cf',
		'd1',
		'migrations',
		'apply',
		'uuid-1',
		'--local'
	]);
});

test('--remote is dropped because cf runs remote unless told --local', () => {
	expect(d1Arguments('uuid-1', ['query', '--remote', '--sql:file', 'scripts/a.sql'])).toEqual([
		'cf',
		'd1',
		'query',
		'uuid-1',
		'--sql:file',
		'scripts/a.sql'
	]);
});

test('a missing, repeated or contradictory target is refused', () => {
	expect(() => d1Arguments('uuid-1', ['query', '--sql', 'select 1'])).toThrow(/--local|--remote/);
	expect(() => d1Arguments('uuid-1', ['query', '--local', '--remote'])).toThrow(/--local|--remote/);
	expect(() => d1Arguments('uuid-1', ['query', '--local', '--local'])).toThrow(/--local|--remote/);
});

test('without a subcommand there is nothing to run', () => {
	expect(() => d1Arguments('uuid-1', ['--local'])).toThrow(/subcommand/);
});
