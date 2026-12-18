import { isHttpError } from '@sveltejs/kit';
import { render } from 'svelte/server';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createFixture, MANAGER, SALES, payPayroll } from '#lib/server/db/fixture.ts';
import { useTestEnvironment } from '#lib/server/test-workers.ts';
import { saveDraft, openWeek } from '#lib/server/services/payroll.ts';
import { withoutComments } from '#lib/test-html.ts';
import { load } from './+page.server';
import Page from './+page.svelte';

const state = vi.hoisted(() => ({ page: { url: new URL('http://localhost/nomina') } }));
vi.mock('$app/state', () => state);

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
