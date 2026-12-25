import { expect, test } from 'vitest';
import { GET } from './+server';

test('the old address redirects for good to /alistar, keeping the query', () => {
	const event = { url: new URL('http://localhost/reportes/alistar?desde=2026-10-01&persona=7') };
	expect.assertions(2);
	try {
		GET(event as never);
	} catch (thrown) {
		expect(thrown).toMatchObject({
			status: 308,
			location: '/alistar?desde=2026-10-01&persona=7'
		});
		expect(GET).toBeTypeOf('function');
	}
});
