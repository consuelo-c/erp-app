import { beforeEach, expect, test } from 'vitest';
import { createFixture, MANAGER, SALES } from '#lib/server/db/fixture.ts';
import { useTestEnvironment } from '#lib/server/test-workers.ts';
import type { OrderStatus } from '#lib/server/services/orders.ts';
import { load } from './+page.server';

let fixture: ReturnType<typeof createFixture>;

beforeEach(() => {
	fixture = createFixture();
	useTestEnvironment({ DB: fixture.db });
});

function eventOf(id: number, user: typeof SALES) {
	return { locals: { user }, params: { id: String(id) } };
}

async function locksOf(status: OrderStatus, user: typeof SALES) {
	const id = await fixture.order({ status });
	const data = (await load(eventOf(id, user) as never)) as { locks: object };
	return data.locks;
}

test('Editar tells which trips are locked for the actor', async () => {
	expect(await locksOf('DELIVERED', SALES)).toEqual({ delivery: true, pickup: false });
	expect(await locksOf('DELIVERED', MANAGER)).toEqual({ delivery: false, pickup: false });
	expect(await locksOf('CONFIRMED', SALES)).toEqual({ delivery: false, pickup: false });
});
