import { isHttpError } from '@sveltejs/kit';
import { render } from 'svelte/server';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createFixture, MANAGER, SALES, payPayroll } from '#lib/server/db/fixture.ts';
import { useTestEnvironment } from '#lib/server/test-workers.ts';
import { saveDraft, openWeek, type PayrollRunsPage } from '#lib/server/services/payroll.ts';
import { withoutComments } from '#lib/test-html.ts';
import { load } from './+page.server';
import Page from './+page.svelte';

const WEEK = '2026-10-12';

let db: D1Database;
let employeeId: number;

beforeEach(async () => {
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime(new Date('2026-10-17T17:00:00Z'));
	const fixture = createFixture();
	useTestEnvironment({ DB: fixture.db });
	({ db } = fixture);
	const ana = await fixture.employee({
		roles: ['WAREHOUSE'],
		full_name: 'Ana Pérez',
		start: '2026-07-01'
	});
	employeeId = Number(ana.employeeId);
	const { draft } = (await openWeek(db, { employeeId, week: WEEK }, MANAGER))!;
	const form = {
		employee_id: String(employeeId),
		period_start: WEEK,
		week_number: String(draft!.weekNumber),
		payment_date: draft!.paymentDate,
		NON_SALARY_BONUS: '0',
		LOANS: '0',
		OTHER: '0',
		...Object.fromEntries(
			draft!.earnings
				.filter(({ qty }) => null !== qty)
				.map(({ concept, qty }) => [concept, String(qty)])
		)
	};
	await saveDraft(db, form, MANAGER);
	await payPayroll(db, { ...form, payment_method: 'CASH' });
});

afterEach(() => {
	vi.useRealTimers();
});

const cookies = { get: () => undefined, set: () => {}, delete: () => {} };

function eventFor(search: string, user = MANAGER) {
	return {
		cookies,
		locals: { user },
		url: new URL(`http://localhost/nomina${search}`)
	};
}

async function screenOf(search = ''): Promise<string> {
	const data = await load(eventFor(search) as never);
	return withoutComments(render(Page, { props: { data } as never }).body);
}

test('the list shows Semana, Fecha, Empleado and Estado, each row linking to its run', async () => {
	const html = await screenOf();
	expect(html).toMatch(/Semana[\s\S]*Fecha[\s\S]*Empleado[\s\S]*Estado/);
	expect(html).toMatch(/href="\/nomina\/1"[^>]*>1 · 2026</);
	expect(html).toContain('Ana Pérez');
	expect(html).toContain('Pagada');
});

test('«Registrar pago» sits by the title and opens /nomina/nueva', async () => {
	const html = await screenOf();
	expect(html).toMatch(/<h1[\s\S]*Nómina[\s\S]*href="\/nomina\/nueva"[^>]*>[\s\S]*Registrar pago/);
	expect(html).not.toContain('screen__action');
});

test('the filters are Desde, Hasta, Empleado and Estado, and they narrow the list', async () => {
	const html = await screenOf();
	for (const label of ['Desde', 'Hasta', 'Empleado', 'Estado', 'Todos', 'Pagado', 'Borrador']) {
		expect(html).toContain(label);
	}
	expect(await screenOf('?texto=zzz')).toContain('Ninguna liquidación coincide');
	expect(await screenOf('?estado=DRAFT')).toContain('Ninguna liquidación coincide');
});

test('only ADMIN and MANAGER open the list', async () => {
	const thrown = await Promise.resolve(load(eventFor('', SALES) as never)).catch(
		(error: unknown) => error
	);
	expect(isHttpError(thrown, 403)).toBe(true);
});

async function payInWeek(week: string): Promise<void> {
	const { draft } = (await openWeek(db, { employeeId, week }, MANAGER))!;
	const form = {
		employee_id: String(employeeId),
		period_start: week,
		week_number: String(draft!.weekNumber),
		payment_date: draft!.paymentDate,
		NON_SALARY_BONUS: '0',
		LOANS: '0',
		OTHER: '0',
		...Object.fromEntries(
			draft!.earnings
				.filter(({ qty }) => null !== qty)
				.map(({ concept, qty }) => [concept, String(qty)])
		)
	};
	await saveDraft(db, form, MANAGER);
	await payPayroll(db, { ...form, payment_method: 'CASH' });
}

test('«Todas las fechas» lists every liquidación, with empty date fields', async () => {
	await payInWeek('2026-09-28');
	const all = await screenOf('?desde=&hasta=&texto=Ana');
	expect(all).toMatch(/\b2\s+liquidaciones</);
	expect(all).not.toMatch(/name="desde"[^>]*value="[^"]/);
	expect(all).not.toMatch(/name="hasta"[^>]*value="[^"]/);
	expect(all).not.toContain('Todas las fechas');
	expect(all).toContain('value="Ana"');
	expect(all.indexOf('Sáb 17 oct')).toBeLessThan(all.indexOf('Sáb 3 oct'));
});

test('one open end lists everything up to Hasta, or from Desde on', async () => {
	await payInWeek('2026-09-28');
	expect(await screenOf('?desde=&hasta=2026-10-10')).toMatch(/\b1\s+liquidación</);
	expect(await screenOf('?desde=2026-10-10&hasta=')).toMatch(/\b1\s+liquidación</);
	expect(await screenOf('?desde=&hasta=2026-12-31')).toMatch(/\b2\s+liquidaciones</);
});

test('no date parameters list only this week', async () => {
	await payInWeek('2026-09-28');
	expect(await screenOf()).toMatch(/\b1\s+liquidación</);
});

test('plain /nomina after «Todas las fechas» comes back to all dates and loads', async () => {
	await payInWeek('2026-09-28');
	const jar = new Map<string, string>();
	const saving = {
		get: (name: string) => jar.get(name),
		set: (name: string, value: string) => void jar.set(name, value),
		delete: (name: string) => void jar.delete(name)
	};
	await load({
		cookies: saving,
		locals: { user: MANAGER },
		url: new URL('http://localhost/nomina?desde=&hasta=')
	} as never);
	const thrown = await Promise.resolve(
		load({
			cookies: saving,
			locals: { user: MANAGER },
			url: new URL('http://localhost/nomina')
		} as never)
	).catch((error: unknown) => error);
	const location = (thrown as { location: string }).location;
	expect(location).toContain('desde=&hasta=');
	const data = (await load({
		cookies: saving,
		locals: { user: MANAGER },
		url: new URL(`http://localhost${location}`)
	} as never))!;
	expect(data.runs.total).toBe(2);
});

test('sorts by every column, newest payment date first by default', async () => {
	await payInWeek('2026-09-28');
	const ids = async (search: string) => {
		const data = (await load(eventFor(`?desde=&hasta=${search}`) as never)) as unknown as {
			runs: PayrollRunsPage;
		};
		return data.runs.runs.map((run) => run.id);
	};
	// The run of 12 Oct is id 1 and was paid on 17 Oct; the run of 28 Sep is id 2, paid on 3 Oct.
	expect(await ids('')).toEqual([1, 2]);
	expect(await ids('&orden=date&dir=asc')).toEqual([2, 1]);
	expect(await ids('&orden=week&dir=asc')).toEqual([2, 1]);
	expect(await ids('&orden=week&dir=desc')).toEqual([1, 2]);
	expect(await ids('&orden=employee&dir=desc')).toEqual([2, 1]);
	expect(await ids('&orden=status&dir=asc')).toHaveLength(2);
});

test('the table reads Semana | Fecha | Empleado | Estado', async () => {
	const html = await screenOf();
	const headings = [...html.matchAll(/<th[^>]*>(?:<a[^>]*>)?([^<]+)/g)].map(([, text]) =>
		text.trim()
	);
	expect(headings).toEqual(['Semana', 'Fecha', 'Empleado', 'Estado']);
});
