import { isHttpError } from '@sveltejs/kit';
import { getTodaysDate, getWeekStart } from '#lib/datetime.ts';
import { withoutComments } from '#lib/test-html.ts';
import { render } from 'svelte/server';
import { beforeEach, expect, test } from 'vitest';
import { ROLE_REFUSED } from '#lib/allows.ts';
import {
	ADMIN,
	createFixture,
	DRIVER,
	MANAGER,
	SALES,
	TEST_PASSWORD,
	TEST_PEPPER,
	WAREHOUSE
} from '#lib/server/db/fixture.ts';
import { useTestEnvironment } from '#lib/server/test-workers.ts';
import { logIn } from '#lib/server/services/auth.ts';
import { createEmployee, getEmployee } from '#lib/server/services/employees.ts';
import { actions, load } from './+page.server';
import Page from './+page.svelte';

let db: D1Database;
let fixture: ReturnType<typeof createFixture>;

beforeEach(() => {
	fixture = createFixture();
	useTestEnvironment({ DB: fixture.db });
	({ db } = fixture);
});

function eventFor(id: number, fields: object = {}, user = MANAGER) {
	const body = new URLSearchParams(fields as Record<string, string>);
	return {
		locals: { user },
		params: { id: String(id) },
		request: new Request('http://localhost', { method: 'POST', body })
	};
}

async function screenOf(id: number, form: unknown = null, user = MANAGER): Promise<string> {
	const data = await load(eventFor(id, {}, user) as never);
	return withoutComments(render(Page, { props: { data, form } as never }).body);
}

async function hired(): Promise<number> {
	const { employeeId } = await fixture.employee({
		roles: ['WAREHOUSE'],
		full_name: 'Carlos Vélez'
	});
	return Number(employeeId);
}

test("«Notas internas» is the last section, with «Agregar nota» and its author's «Cambiar»", async () => {
	const id = await hired();
	const empty = await screenOf(id);
	expect(empty).toContain('Notas internas (0)');
	expect(empty).toContain('Sin notas. Solo las ve el equipo.');
	expect(empty).toContain('Agregar nota');
	const added = await actions.agregarNota(
		eventFor(id, { text: 'Pide permiso los viernes' }) as never
	);
	expect(added).toEqual({ noteAdded: true });
	const html = await screenOf(id, added);
	expect(html).toContain('Notas internas (1)');
	expect(html).toContain('value="Carlos Vélez"');
	expect(html).not.toContain('Datos guardados');
	expect(html).toMatch(/manager · [^<]*·\s*<button[^>]*>\s*Cambiar/);
	expect(html.lastIndexOf('section-title')).toBe(
		html.indexOf('Notas internas') - 'section-title">'.length
	);
});

test("a blank nota is the dialog's message; a nota is changed by its author", async () => {
	const id = await hired();
	expect(await actions.agregarNota(eventFor(id, { text: ' ' }) as never)).toMatchObject({
		status: 400,
		data: { addNoteMessage: 'Escribe la nota' }
	});
	await actions.agregarNota(eventFor(id, { text: 'Pide permiso' }) as never);
	const [note] = (await getEmployee(db, id, MANAGER))?.notes ?? [];
	const changed = { note_id: String(note.id), text: 'Pide permiso los viernes' };
	expect(await actions.cambiarNota(eventFor(id, changed) as never)).toEqual({
		noteChanged: true
	});
	expect((await getEmployee(db, id, MANAGER))?.notes[0].text).toBe('Pide permiso los viernes');
});

test("SALES, WAREHOUSE and DRIVER may not read or add an employee's notas", async () => {
	const id = await hired();
	for (const user of [SALES, WAREHOUSE, DRIVER]) {
		const added = Promise.resolve().then(() =>
			actions.agregarNota(eventFor(id, { text: 'Nota' }, user) as never)
		);
		expect(isHttpError(await added.catch((thrown: unknown) => thrown), 403)).toBe(true);
		const read = Promise.resolve().then(() => load(eventFor(id, {}, user) as never));
		expect(isHttpError(await read.catch((thrown: unknown) => thrown), 403)).toBe(true);
	}
});

test('the «⋯» menu lists «Horas» and «Nómina» before its actions, retired included; no link row', async () => {
	const id = await hired();
	const today = getTodaysDate();
	const { idNumber } = (await getEmployee(db, id, MANAGER))!;
	const horas = `href="/horas/empleado/${id}/${getWeekStart(today)}/${today}"`;
	const nomina = `href="/nomina?texto=${idNumber}&amp;desde=&amp;hasta="`;
	for (const stage of ['active', 'retired']) {
		if ('retired' === stage) {
			await actions.end(eventFor(id, { end: today }) as never);
		}
		const html = await screenOf(id);
		expect(html).toContain(horas);
		expect(html).toContain(nomina);
		expect(html).not.toContain('aria-label="Ver de');
		expect(html.indexOf(' Horas</a>')).toBeLessThan(html.indexOf(' Nómina</a>'));
		expect(html.indexOf(' Nómina</a>')).toBeLessThan(html.indexOf(' Agregar nota</button>'));
		expect(html.indexOf(' Horas</a>')).toBeLessThan(html.indexOf('id="save"'));
	}
});

async function allowsOf(id: number, user = MANAGER) {
	const data = (await load(eventFor(id, {}, user) as never)) as {
		employee: { allows: { deactivateLogin: string | null } };
	};
	return data.employee.allows.deactivateLogin;
}

async function withoutLogin(): Promise<number> {
	const saved = await createEmployee(
		db,
		{
			full_name: 'Sin Login',
			phone: '3019999991',
			document_id: '29999991',
			monthly_salary: '1.750.905',
			position: 'Bodega',
			start: '2024-01-01'
		},
		MANAGER
	);
	if (!saved.ok) {
		throw new Error(saved.message);
	}
	return Number(saved.id);
}

function loginActive(id: number): unknown {
	return fixture.database.prepare('select active from users where employee_id = ?').get(id)?.active;
}

test("an admin deactivates the employee's login from the employee page", async () => {
	const id = await hired();
	expect(await actions.deactivateLogin(eventFor(id, {}, ADMIN) as never)).toBeNull();
	expect(loginActive(id)).toBe(0);
	expect((await getEmployee(db, id, MANAGER))?.login?.isActive).toBe(false);
});

test('a manager is refused by role; the login stays active', async () => {
	const id = await hired();
	const refused = Promise.resolve().then(() => actions.deactivateLogin(eventFor(id) as never));
	expect(isHttpError(await refused.catch((thrown: unknown) => thrown), 403)).toBe(true);
	expect(loginActive(id)).toBe(1);
});

test("the action refuses the admin's own login", async () => {
	const own = await fixture.employee({ roles: ['ADMIN'] });
	expect(
		await actions.deactivateLogin(eventFor(Number(own.employeeId), {}, own) as never)
	).toMatchObject({
		status: 400,
		data: { message: 'No puedes desactivar tu propio login' }
	});
	expect(loginActive(Number(own.employeeId))).toBe(1);
});

test('an employee without a login has nothing to deactivate', async () => {
	const id = await withoutLogin();
	expect(await actions.deactivateLogin(eventFor(id, {}, ADMIN) as never)).toMatchObject({
		status: 400
	});
});

test('«Login» links an admin to the login, active or not; a manager and a loginless employee get none', async () => {
	const id = await hired();
	const { login } = (await getEmployee(db, id, ADMIN))!;
	const link = `href="/logins/${login!.id}"`;
	expect(await screenOf(id, null, ADMIN)).toContain(link);
	expect(await screenOf(id, null, ADMIN)).toMatch(
		/ Nómina<\/a>[\s\S]* Login<\/a>[\s\S]* Agregar nota<\/button>/
	);
	expect(await screenOf(id)).not.toContain(' Login</a>');
	await actions.deactivateLogin(eventFor(id, {}, ADMIN) as never);
	expect(await screenOf(id, null, ADMIN)).toContain(link);
	expect(await screenOf(await withoutLogin(), null, ADMIN)).not.toContain(' Login</a>');
});

test("a manager's «Terminar contrato» dialog says the active login stays", async () => {
	const sentence = 'Su login sigue activo: un administrador debe desactivarlo.';
	const id = await hired();
	expect(await screenOf(id)).toContain(sentence);
	expect(await screenOf(id, null, ADMIN)).not.toContain(sentence);
	expect(await screenOf(await withoutLogin())).not.toContain(sentence);
	await actions.deactivateLogin(eventFor(id, {}, ADMIN) as never);
	expect(await screenOf(id)).not.toContain(sentence);
});

test("the admin's confirm applies to an active login that isn't their own", async () => {
	const id = await hired();
	expect(await allowsOf(id, ADMIN)).toBeNull();
	expect(await allowsOf(id)).toBe(ROLE_REFUSED);
	expect(await allowsOf(await withoutLogin(), ADMIN)).toBe('Este empleado no tiene login');
	const own = await fixture.employee({ roles: ['ADMIN'] });
	expect(await allowsOf(Number(own.employeeId), own)).toBe('No puedes desactivar tu propio login');
	await actions.deactivateLogin(eventFor(id, {}, ADMIN) as never);
	expect(await allowsOf(id, ADMIN)).toBe('Este login ya está inactivo');
});

test('deactivating ends the login sessions and records the change with the admin', async () => {
	const id = await hired();
	const { username } = (await getEmployee(db, id, ADMIN))!.login!;
	const secrets = { pepper: TEST_PEPPER, adminPassword: 'clave-admin' };
	const context = { secrets, request: { ip: null, userAgent: null } };
	await logIn(db, { username, password: TEST_PASSWORD }, context);
	expect(fixture.database.prepare('select count(*) as count from sessions').get()?.count).toBe(1);
	await actions.deactivateLogin(eventFor(id, {}, ADMIN) as never);
	expect(fixture.database.prepare('select count(*) as count from sessions').get()?.count).toBe(0);
	expect(
		fixture.database
			.prepare("select actor_username from events where entity_type = 'USER' order by id desc")
			.get()
	).toEqual({ actor_username: ADMIN.username });
});

test('a refused deactivation shows its message and leaves the contract terminated', async () => {
	const own = await fixture.employee({ roles: ['ADMIN'] });
	const id = Number(own.employeeId);
	expect(await actions.end(eventFor(id, { end: getTodaysDate() }, own) as never)).toBeNull();
	const refused = await actions.deactivateLogin(eventFor(id, {}, own) as never);
	const html = await screenOf(id, (refused as { data: unknown }).data, own);
	expect(html).toContain('No puedes desactivar tu propio login');
	expect((await getEmployee(db, id, own))?.isEmployed).toBe(false);
});

test('a refused «Terminar contrato» keeps the date that was typed and shows the refusal', async () => {
	const id = await hired();
	const refused = (await actions.end(eventFor(id, { end: '1990-01-01' }) as never)) as {
		status: number;
		data: object;
	};
	expect(refused.status).toBe(400);
	const html = await screenOf(id, refused.data);
	expect(html).toContain('La fecha de retiro no puede ser anterior al ingreso');
	expect(html).toMatch(/<input[^>]*name="end"[^>]*value="1990-01-01"/);
});

test('a refused «Reingresar» keeps the date that was typed and shows the refusal', async () => {
	const id = await hired();
	const refused = (await actions.rehire(eventFor(id, { start: '2030-01-01' }) as never)) as {
		status: number;
		data: object;
	};
	expect(refused.status).toBe(400);
	const html = await screenOf(id, refused.data);
	expect(html).toContain('Este empleado ya está trabajando');
	expect(html).toMatch(/<input[^>]*name="start"[^>]*value="2030-01-01"/);
});
