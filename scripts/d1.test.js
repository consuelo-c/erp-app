import { expect, test } from 'vitest';
import { d1Arguments } from './d1.js';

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
