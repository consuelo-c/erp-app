import { isHttpError } from '@sveltejs/kit';
import { expect, test } from 'vitest';
import { DRIVER, WAREHOUSE } from '#lib/server/db/fixture.ts';
import { load } from './+page.server';

test('WAREHOUSE and DRIVER get a 403 on the order printout under /pedidos', async () => {
	for (const user of [WAREHOUSE, DRIVER]) {
		const event = { locals: { user }, params: { id: '1' }, platform: undefined };
		await expect(load(event as never)).rejects.toSatisfy((thrown) => isHttpError(thrown, 403));
	}
});
