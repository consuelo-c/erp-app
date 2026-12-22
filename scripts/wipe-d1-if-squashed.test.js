import { expect, test } from 'vitest';
import { executeArguments, resolveMigrationDrift } from './wipe-d1-if-squashed.js';

const files = ['0000_init.sql', '0001_orders.sql'];

test('no drift while the applied migrations are a prefix of migrations/', () => {
	expect(resolveMigrationDrift([], files, 0)).toBe('none');
	expect(resolveMigrationDrift(['0000_init.sql'], files, 0)).toBe('none');
	expect(resolveMigrationDrift(files, files, 5)).toBe('none');
});

test('wipes after a squash when orders is missing or empty', () => {
	expect(resolveMigrationDrift(['0000_skeleton.sql'], files, 0)).toBe('wipe');
	expect(resolveMigrationDrift([...files, '0002_gone.sql'], files, 0)).toBe('wipe');
});

test('refuses after a squash when orders has rows', () => {
	expect(resolveMigrationDrift(['0000_skeleton.sql'], files, 1)).toBe('refuse');
});

test('the local call adds --local and runs against the UUID, not the name', () => {
	const database = { id: 'uuid-1', name: 'db', target: '--local' };
	expect(executeArguments(database, 'select 1')).toEqual([
		'cf',
		'd1',
		'query',
		'uuid-1',
		'--sql',
		'select 1',
		'--local'
	]);
});

test('the remote call adds no flag', () => {
	const database = { id: 'uuid-1', name: 'db', target: '--remote' };
	expect(executeArguments(database, 'select 1')).toEqual([
		'cf',
		'd1',
		'query',
		'uuid-1',
		'--sql',
		'select 1'
	]);
});
