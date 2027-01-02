import { render } from 'svelte/server';
import { beforeEach, expect, test } from 'vitest';
import { ADMIN, createFixture, MANAGER } from '#lib/server/db/fixture.ts';
import { PAGE_SIZE } from '#lib/server/query.ts';
import { deactivateLogin, type LoginsPage } from '#lib/server/services/logins.ts';
import { useTestEnvironment } from '#lib/server/test-workers.ts';
import { withoutComments } from '#lib/test-html.ts';
import { load } from './+page.server';
import Page from './+page.svelte';

let fixture: ReturnType<typeof createFixture>;

const cookies = { get: () => undefined, set: () => {}, delete: () => {} };

beforeEach(async () => {
	fixture = createFixture();
	useTestEnvironment({ DB: fixture.db });
	await fixture.employee({ roles: ['WAREHOUSE'], full_name: 'Carlos Vélez', username: 'bodega' });
	await fixture.employee({ roles: ['SALES'], full_name: 'Ana Pérez', username: 'ventas' });
	await fixture.employee({
		roles: ['DRIVER', 'WAREHOUSE'],
		full_name: 'Jorge Salamanca',
		username: 'conductor'
	});
	const old = await fixture.employee({
		roles: ['SALES'],
		full_name: 'Luis Gómez',
		username: 'antiguo'
	});
	const row = await fixture.db
		.prepare('select id from users where username = ?')
		.bind(old.username)
		.first<{ id: number }>();
	await deactivateLogin(fixture.db, { id: row!.id }, ADMIN);
});

async function dataOf(search = '', user = ADMIN) {
	return (await load({
		cookies,
		locals: { user },
		url: new URL(`http://localhost/logins${search}`)
	} as never)) as unknown as LoginsPage;
}

const namesOf = async (search = '') => (await dataOf(search)).logins.map((login) => login.username);

test('starts on Activos in username order, and the filter reaches Inactivos and Todos', async () => {
	expect(await namesOf()).toEqual(['bodega', 'conductor', 'ventas']);
	expect(await namesOf('?estado=inactivos')).toEqual(['antiguo']);
	expect(await namesOf('?estado=todos')).toEqual(['antiguo', 'bodega', 'conductor', 'ventas']);
});

test('the text search finds a login by username or employee name', async () => {
	expect(await namesOf('?texto=bod')).toEqual(['bodega']);
	expect(await namesOf('?texto=perez')).toEqual(['ventas']);
});

test('sorts by every column, status with Activo first', async () => {
	const sorted = async (column: string, direction = 'asc') =>
		namesOf(`?estado=todos&orden=${column}&dir=${direction}`);
	expect(await sorted('username', 'desc')).toEqual(['ventas', 'conductor', 'bodega', 'antiguo']);
	expect(await sorted('employee')).toEqual(['ventas', 'bodega', 'conductor', 'antiguo']);
	expect(await sorted('roles')).toEqual(['bodega', 'conductor', 'antiguo', 'ventas']);
	expect((await sorted('status')).at(-1)).toBe('antiguo');
});

test('pages hold PAGE_SIZE logins', async () => {
	for (let i = 0; i < PAGE_SIZE; i += 1) {
		await fixture.employee({ roles: ['SALES'], username: `zeta${String(i).padStart(2, '0')}` });
	}
	const first = await dataOf();
	expect(first.logins).toHaveLength(PAGE_SIZE);
	expect(first.pageCount).toBe(2);
});

test('only ADMIN opens it', async () => {
	await expect(dataOf('', MANAGER)).rejects.toMatchObject({ status: 403 });
});

test('renders Usuario | Empleado | Roles | Estado, linking each row', async () => {
	const data = await dataOf('?estado=todos');
	const html = withoutComments(render(Page, { props: { data } as never }).body);
	const headings = [...html.matchAll(/<th[^>]*>(?:<a[^>]*>)?([^<]+)/g)].map(([, text]) =>
		text.trim()
	);
	expect(headings).toEqual(['Usuario', 'Empleado', 'Roles', 'Estado']);
	expect(html).toMatch(/href="\/logins\/\d+"/);
	expect(html).toContain('Inactivo');
	expect(html).toContain('4 logins');
});

test('filters that hide every login keep the form and the records, never «Aún no hay logins»', async () => {
	const hidden = await dataOf('?texto=zzzz');
	expect(hidden).toMatchObject({ logins: [], hasRecords: true });
	const html = withoutComments(render(Page, { props: { data: hidden } as never }).body);
	expect(html).toContain('Ningún login coincide con estos filtros.');
	expect(html).toContain('<form');
});
