import { render } from 'svelte/server';
import { beforeEach, expect, test } from 'vitest';
import { createFixture, MANAGER, SALES } from '#lib/server/db/fixture.ts';
import { PAGE_SIZE } from '#lib/server/query.ts';
import { endEmployment, rehire, type Roster } from '#lib/server/services/employees.ts';
import { useTestEnvironment } from '#lib/server/test-workers.ts';
import { withoutComments } from '#lib/test-html.ts';
import { load } from './+page.server';
import Page from './+page.svelte';

let fixture: ReturnType<typeof createFixture>;
let ids: Record<string, number>;

const cookies = { get: () => undefined, set: () => {}, delete: () => {} };

beforeEach(async () => {
	fixture = createFixture();
	useTestEnvironment({ DB: fixture.db });
	const hire = async (fields: Record<string, string>) =>
		(await fixture.employee({ roles: ['WAREHOUSE'], ...fields })).employeeId!;
	ids = {
		ana: await hire({
			full_name: 'Ana Pérez',
			document_id: '1036452118',
			start: '2024-03-01',
			position: 'Vendedora'
		}),
		carlos: await hire({
			full_name: 'Carlos Vélez',
			document_id: '71384902',
			start: '2023-05-10',
			position: 'Bodega'
		}),
		jorge: await hire({
			full_name: 'Jorge Salamanca',
			document_id: '98552017',
			start: '2022-02-01',
			position: 'Conductor'
		})
	};
	await endEmployment(fixture.db, { id: ids.jorge, end: '2024-06-30' }, MANAGER);
});

async function dataOf(search = '', user = MANAGER) {
	return (await load({
		cookies,
		locals: { user },
		url: new URL(`http://localhost/personal${search}`)
	} as never)) as unknown as Roster;
}

const namesOf = async (search = '') =>
	(await dataOf(search)).employees.map((employee) => employee.fullName);

test('starts on Activos in name order, and the filter reaches Retirados and Todos', async () => {
	expect(await namesOf()).toEqual(['Ana Pérez', 'Carlos Vélez']);
	expect(await namesOf('?estado=retirados')).toEqual(['Jorge Salamanca']);
	expect(await namesOf('?estado=todos')).toEqual(['Ana Pérez', 'Carlos Vélez', 'Jorge Salamanca']);
});

test('the text search finds a person by name or by cédula', async () => {
	expect(await namesOf('?texto=velez')).toEqual(['Carlos Vélez']);
	expect(await namesOf('?texto=1036452')).toEqual(['Ana Pérez']);
	expect(await namesOf('?texto=98552017&estado=todos')).toEqual(['Jorge Salamanca']);
});

test('a rehired person shows the dates of the latest period', async () => {
	await rehire(fixture.db, { id: ids.jorge, start: '2025-02-03' }, MANAGER);
	const { employees } = await dataOf('?texto=Salamanca');
	expect(employees).toMatchObject([{ start: '2025-02-03', end: null }]);
});

test('sorts by every column, in either direction, status with Activo first', async () => {
	const sorted = async (column: string, direction = 'asc') =>
		namesOf(`?estado=todos&orden=${column}&dir=${direction}`);
	expect(await sorted('name', 'desc')).toEqual(['Jorge Salamanca', 'Carlos Vélez', 'Ana Pérez']);
	expect(await sorted('position')).toEqual(['Carlos Vélez', 'Jorge Salamanca', 'Ana Pérez']);
	expect(await sorted('status')).toEqual(['Ana Pérez', 'Carlos Vélez', 'Jorge Salamanca']);
	expect(await sorted('start')).toEqual(['Jorge Salamanca', 'Carlos Vélez', 'Ana Pérez']);
	expect(await sorted('end')).toEqual(['Jorge Salamanca', 'Ana Pérez', 'Carlos Vélez']);
});

test('pages hold PAGE_SIZE people', async () => {
	for (let i = 0; i < PAGE_SIZE; i += 1) {
		await fixture.employee({
			roles: ['SALES'],
			full_name: `Persona ${String(i).padStart(2, '0')}`
		});
	}
	const first = await dataOf();
	expect(first.employees).toHaveLength(PAGE_SIZE);
	expect(first.pageCount).toBe(2);
	expect((await dataOf('?pagina=2')).employees).toHaveLength(2);
});

test('only ADMIN and MANAGER open it', async () => {
	await expect(dataOf('', SALES)).rejects.toMatchObject({ status: 403 });
});

test('renders Nombre | Cargo | Estado | Fecha de ingreso | Fecha de retiro, linking each row', async () => {
	const data = await dataOf('?estado=todos');
	const html = withoutComments(render(Page, { props: { data } as never }).body);
	const headings = [...html.matchAll(/<th[^>]*>(?:<a[^>]*>)?([^<]+)/g)].map(([, text]) =>
		text.trim()
	);
	expect(headings).toEqual(['Nombre', 'Cargo', 'Estado', 'Fecha de ingreso', 'Fecha de retiro']);
	expect(html).toMatch(new RegExp(`href="/personal/${ids.jorge}"`));
	expect(html).toContain('Retirado');
	expect(html).toContain('3 empleados');
});

test('an empty roster shows the invitation, a filter with no match does not', async () => {
	const none = await dataOf('?texto=zzzz');
	expect(withoutComments(render(Page, { props: { data: none } as never }).body)).toContain(
		'Ningún empleado coincide'
	);
	const empty = createFixture();
	useTestEnvironment({ DB: empty.db });
	const html = withoutComments(render(Page, { props: { data: await dataOf() } as never }).body);
	expect(html).toContain('Aún no hay empleados');
});

test('people that the Activos filter hides keep the form, so Retirados stays reachable', async () => {
	const hidden = await dataOf('?estado=retirados&texto=zzzz');
	expect(hidden).toMatchObject({ employees: [], hasRecords: true });
	const html = withoutComments(render(Page, { props: { data: hidden } as never }).body);
	expect(html).toContain('Ningún empleado coincide con estos filtros.');
	expect(html).toContain('<form');
});
