import { isHttpError } from '@sveltejs/kit';
import { expect, test } from 'vitest';
import type { Role } from '#lib/roles.ts';
import type { Actor } from '#lib/server/actor.ts';
import { createFixture } from '#lib/server/db/fixture.ts';
import { useTestEnvironment } from '#lib/server/test-workers.ts';
import { actions as cashEntryActions, load as loadCashEntry } from '../pagos/+page.server';
import { load as loadList } from './+page.server';
import { load as loadDetail } from './[id]/+page.server';
import { actions as editActions, load as loadEdit } from './[id]/editar/+page.server';
import { load as loadPrintout } from './[id]/impresion/+page.server';
import { actions as issueActions, load as loadIssue } from './nueva/+page.server';

const HANDLERS = [
	loadList,
	loadDetail,
	loadIssue,
	loadEdit,
	loadPrintout,
	issueActions.default,
	editActions.default
];

function eventFor(role: Role) {
	const user: Actor = { username: 'ventas', employeeId: null, roles: [role], kind: 'user' };
	return {
		locals: { user },
		cookies: { get: () => undefined, set: () => {}, delete: () => {} },
		params: { id: '1' },
		url: new URL('https://erp.test/cuentas-de-cobro')
	};
}

function run(handler: unknown, role: Role): Promise<unknown> {
	return (async () => (handler as (event: never) => unknown)(eventFor(role) as never))();
}

test('WAREHOUSE and DRIVER get the no-permission screen on every /cuentas-de-cobro route', async () => {
	for (const role of ['WAREHOUSE', 'DRIVER'] satisfies Role[]) {
		for (const handler of HANDLERS) {
			await expect(run(handler, role)).rejects.toSatisfy((thrown) => isHttpError(thrown, 403));
		}
	}
});

test('SALES opens every /cuentas-de-cobro route, as MANAGER and ADMIN', async () => {
	useTestEnvironment({ DB: createFixture().db });
	for (const role of ['SALES', 'MANAGER', 'ADMIN'] satisfies Role[]) {
		for (const handler of HANDLERS) {
			const thrown = await run(handler, role).then(
				() => undefined,
				(error: unknown) => error
			);
			expect(isHttpError(thrown, 403)).toBe(false);
		}
	}
});

test("SALES still gets the no-permission screen in Caja's entry form", async () => {
	for (const handler of [loadCashEntry, cashEntryActions.default]) {
		await expect(run(handler, 'SALES')).rejects.toSatisfy((thrown) => isHttpError(thrown, 403));
	}
});

test('the list reads its sort from ?orden= and ?dir=, and remembers it with the other filters', async () => {
	useTestEnvironment({ DB: createFixture().db });
	const saved: string[] = [];
	const event = {
		...eventFor('SALES'),
		cookies: { get: () => undefined, set: (_: string, value: string) => saved.push(value) },
		url: new URL('https://erp.test/cuentas-de-cobro?orden=id&dir=asc&texto=post')
	};
	const page = (await (loadList as (event: never) => unknown)(event as never)) as {
		filters: object;
	};
	expect(page.filters).toMatchObject({ sort: 'id', direction: 'asc', text: 'post' });
	expect(saved).toEqual(['orden=id&dir=asc&texto=post']);
});
