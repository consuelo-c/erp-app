import { expect, test } from 'vitest';
import { toPathnames } from './precache.ts';

test('manifest paths come back as pathnames with the leading slash', () => {
	expect(
		toPathnames([{ path: '_app/immutable/entry/app.abc123.js' }, { path: 'icon-192.png' }])
	).toEqual(['/_app/immutable/entry/app.abc123.js', '/icon-192.png']);
});

test('the set built from them matches the pathname of a request', () => {
	const assets = new Set(toPathnames([{ path: 'manifest.json' }]));
	expect(assets.has(new URL('https://app.consueloc.com/manifest.json').pathname)).toBe(true);
});
