import { isHttpError } from '@sveltejs/kit';
import { beforeEach, expect, test } from 'vitest';
import { createFixture, DRIVER, SALES } from '#lib/server/db/fixture.ts';
import { useTestEnvironment } from '#lib/server/test-workers.ts';
import type { Actor } from '#lib/server/actor.ts';
import { GET } from './+server';

let fixture: ReturnType<typeof createFixture>;

beforeEach(() => {
	fixture = createFixture();
	useTestEnvironment({ DB: fixture.db });
});

async function ask(query: string, user: Actor = SALES): Promise<unknown> {
	const event = {
		locals: { user },
		url: new URL(`http://localhost/contactos/parecidos?${query}`)
	};
	return (await GET(event as never)).json();
}

test('it answers the contacts with a similar name, or with the phone, for the create forms', async () => {
	const luz = await fixture.contact({ full_name: 'Luz Marina Restrepo', phone: '310 442 8890' });
	const match = [{ id: luz, fullName: 'Luz Marina Restrepo' }];
	expect(await ask('nombre=luz+restrepo')).toEqual({ byName: match, byPhone: [] });
	expect(await ask('telefono=3104428890')).toEqual({ byName: [], byPhone: match });
	expect(await ask('nombre=Luz')).toEqual({ byName: [], byPhone: [] });
});

test('only the roles under the contacts policy ask', async () => {
	try {
		await ask('nombre=luz+restrepo', DRIVER);
		expect.unreachable();
	} catch (thrown) {
		expect(isHttpError(thrown) && thrown.status).toBe(403);
	}
});
