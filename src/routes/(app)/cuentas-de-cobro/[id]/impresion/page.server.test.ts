import { isHttpError } from '@sveltejs/kit';
import { expect, test } from 'vitest';
import type { Role } from '#lib/roles.ts';
import type { Actor } from '#lib/server/actor.ts';
import { load } from './+page.server';

test('WAREHOUSE and DRIVER get a 403 on the printout', async () => {
	for (const role of ['WAREHOUSE', 'DRIVER'] satisfies Role[]) {
		const user: Actor = { username: 'ventas', employeeId: null, roles: [role], kind: 'user' };
		const event = { locals: { user }, params: { id: '4794' }, platform: undefined };
		await expect(load(event as never)).rejects.toSatisfy((thrown) => isHttpError(thrown, 403));
	}
});
