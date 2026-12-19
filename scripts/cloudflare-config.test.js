import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import cloudflareConfig from '../cloudflare.config.ts';
import { findConfigMismatches } from './cloudflare-config.js';

const wranglerConfig = JSON.parse(readFileSync('wrangler.jsonc', 'utf8'));

test('cloudflare.config.ts and wrangler.jsonc name the same Worker, account, database and bucket', () => {
	expect(findConfigMismatches(cloudflareConfig, wranglerConfig)).toEqual([]);
});

test.each([
	['Worker name', { name: 'other' }, 'name'],
	['account ID', { account_id: 'other' }, 'account ID'],
	[
		'D1 database name',
		{
			d1_databases: [
				{ database_name: 'other', database_id: '0af29ce1-8c74-466c-878f-9ad7d3371a00' }
			]
		},
		'D1 database name'
	],
	[
		'D1 database ID',
		{ d1_databases: [{ database_name: 'consueloc-erp-db', database_id: 'other' }] },
		'D1 database ID'
	],
	['bucket name', { r2_buckets: [{ bucket_name: 'other' }] }, 'bucket name']
])('fails when the %s differs', (_label, override, expectedMismatch) => {
	const mismatches = findConfigMismatches(cloudflareConfig, { ...wranglerConfig, ...override });
	expect(mismatches).toHaveLength(1);
	expect(mismatches[0]).toContain(expectedMismatch);
});
