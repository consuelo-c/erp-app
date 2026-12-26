import { render } from 'svelte/server';
import { beforeEach, expect, test, vi } from 'vitest';
import { addDays, getTodaysDate, getWeekStart } from '#lib/datetime.ts';
import type { Actor } from '#lib/server/actor.ts';
import { createFixture, DRIVER, MANAGER } from '#lib/server/db/fixture.ts';
import { useTestEnvironment } from '#lib/server/test-workers.ts';
import { openWeek, saveDraft } from '#lib/server/services/payroll.ts';
import { BANNER_FIRST, CHECK_FIELDS, FORM_IS_NOVALIDATE, withoutComments } from '#lib/test-html.ts';
import { load } from './+page.server';
import Page from './+page.svelte';

const state = vi.hoisted(() => ({ online: { current: true } }));
vi.mock('svelte/reactivity/window', () => ({ online: state.online }));

let db: D1Database;
let fixture: ReturnType<typeof createFixture>;

beforeEach(() => {
	state.online.current = true;
	fixture = createFixture();
	useTestEnvironment({ DB: fixture.db });
	({ db } = fixture);
});

async function bodyOf(
	search: string,
	user: Actor,
	errors: Record<string, string>
): Promise<string> {
	const url = new URL(`http://localhost/pagos${search}`);
	const data = await load({ locals: { user }, url } as never);
	const form = { message: CHECK_FIELDS, errors };
	return withoutComments(render(Page, { props: { data, form } as never }).body);
}

function controlOf(body: string, id: string): string {
	return new RegExp(`<(input|textarea|select)[^>]*id="${id}"[^>]*>`).exec(body)?.[0] ?? '';
}

async function deliveredOrder(): Promise<number> {
	const chairs = await fixture.product({ name: 'Silla Tiffany dorada', rental_price: '2500' });
	const client = await fixture.contact({ full_name: 'Laura Restrepo' });
	return fixture.order({
		client_id: client,
		status: 'DELIVERED',
		rental_days: 2,
		order_items: [{ product_id: chairs, qty: 10, unit_price: 2500 }],
		transport_cost: 1_123_600,
		deposit_amount: 200_000
	});
}

test('the payment form is novalidate and a refusal shows its banner first, outlining each wrong control and group', async () => {
	const id = await deliveredOrder();
	const body = await bodyOf(`?pedido=${id}`, DRIVER, {
		saldo_amount: 'Escribe un valor mayor que cero',
		payment_method: 'Escoge el método'
	});
	expect(body).toMatch(FORM_IS_NOVALIDATE);
	expect(body).toMatch(BANNER_FIRST);
	expect(controlOf(body, 'saldo_amount')).toContain('aria-invalid="true"');
	expect(body).toContain('Escribe un valor mayor que cero</p>');
	expect(body).toMatch(/<fieldset[^>]*class="choice[^"]*choice--invalid/);
});

test('offline, the payment form shows «Sin conexión» through the same banner', async () => {
	const id = await deliveredOrder();
	state.online.current = false;
	const body = await bodyOf(`?pedido=${id}`, DRIVER, {});
	expect(body).toMatch(BANNER_FIRST);
	expect(body).toContain('Sin conexión. Registra el pago cuando tengas señal.');
});

test('the movement form is novalidate with its banner first and its wrong fields outlined', async () => {
	const body = await bodyOf('', MANAGER, {
		description: 'Escribe la descripción',
		payment_method: 'Escoge el método'
	});
	expect(body).toMatch(FORM_IS_NOVALIDATE);
	expect(body).toMatch(BANNER_FIRST);
	expect(controlOf(body, 'description')).toContain('aria-invalid="true"');
	expect(body).toMatch(/<fieldset[^>]*class="choice[^"]*choice--invalid/);
});

test('the payroll form is novalidate, banner first, with «Sin conexión» through the same banner', async () => {
	const { employeeId } = await fixture.employee({
		roles: ['WAREHOUSE'],
		full_name: 'Ana Pérez',
		start: '2026-07-01'
	});
	const week = addDays(getWeekStart(getTodaysDate()), -7);
	const { draft } = (await openWeek(db, { employeeId: Number(employeeId), week }, MANAGER))!;
	await saveDraft(
		db,
		{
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
		},
		MANAGER
	);
	const runId = (await openWeek(db, { employeeId: Number(employeeId), week }, MANAGER))!.draft!
		.runId!;
	const body = await bodyOf(`?liquidacion=${runId}`, MANAGER, {
		payment_method: 'Escoge el medio de pago'
	});
	expect(body).toMatch(FORM_IS_NOVALIDATE);
	expect(body).toMatch(BANNER_FIRST);
	expect(body).toMatch(/<fieldset[^>]*class="choice[^"]*choice--invalid/);
	state.online.current = false;
	expect(await bodyOf(`?liquidacion=${runId}`, MANAGER, {})).toContain('Sin conexión');
});
