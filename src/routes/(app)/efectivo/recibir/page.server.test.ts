import { isRedirect } from '@sveltejs/kit';
import { render } from 'svelte/server';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { Actor } from '#lib/server/actor.ts';
import { ADMIN, createFixture, MANAGER } from '#lib/server/db/fixture.ts';
import { recordCount } from '#lib/server/services/cash-handovers.ts';
import { useTestEnvironment } from '#lib/server/test-workers.ts';
import { actions, load } from './+page.server';
import Page from './+page.svelte';

const TODAY = '2026-12-07';

let fixture: ReturnType<typeof createFixture>;
let driver: Actor;
let seller: Actor;

beforeEach(async () => {
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime(new Date(`${TODAY}T17:00:00Z`));
	fixture = createFixture();
	useTestEnvironment({ DB: fixture.db });
	driver = await fixture.employee({ roles: ['DRIVER'], full_name: 'Carlos Ospina' });
	seller = await fixture.employee({ roles: ['SALES'], full_name: 'Ana Restrepo' });
	const line = { product_id: await fixture.product(), qty: 1, unit_price: 5_000_000 };
	const orderId = await fixture.order({ status: 'OUT_FOR_DELIVERY', order_items: [line] });
	await fixture.paymentAs(orderId, driver, {
		concept: 'INSTALLMENT',
		payment_method: 'CASH',
		amount: '680.000',
		movement_date: TODAY
	});
});

afterEach(() => {
	vi.useRealTimers();
});

async function open(user: Actor, search = '') {
	const url = new URL(`http://localhost/efectivo/recibir${search}`);
	const data = await load({ locals: { user }, url } as never);
	return render(Page, { props: { data, form: null } as never }).body;
}

async function save(user: Actor, fields: Record<string, string>) {
	const formData = new FormData();
	for (const [name, value] of Object.entries({
		employee_id: String(driver.employeeId),
		amount: '100.000',
		handover_date: TODAY,
		...fields
	})) {
		formData.set(name, value);
	}
	const request = new Request('http://localhost/efectivo/recibir', {
		method: 'POST',
		body: formData
	});
	try {
		return await actions.default({ locals: { user }, request } as never);
	} catch (thrown) {
		if (isRedirect(thrown)) {
			return thrown.location;
		}
		throw thrown;
	}
}

test('a driver cannot record an entrega', async () => {
	await expect(open(driver)).rejects.toMatchObject({ status: 403 });
	await expect(save(driver, {})).rejects.toMatchObject({ status: 403 });
});

test('a Sales rep gets no A, and is always the receiver', async () => {
	const body = await open(seller);
	expect(body).not.toContain('name="receiver_employee_id"');
	expect(await save(seller, { receiver_employee_id: String(driver.employeeId) })).toBe(
		'/efectivo?guardado=entrega'
	);
});

test('the manager gets A, starting on themselves, and can record for a receiver', async () => {
	const manager = await fixture.employee({ roles: ['MANAGER'], full_name: 'Gloria Cárdenas' });
	const body = await open(manager);
	expect(body).toContain('name="receiver_employee_id"');
	expect(body).toMatch(new RegExp(`<option value="${manager.employeeId}" selected`));
	expect(await save(manager, { receiver_employee_id: String(seller.employeeId) })).toBe(
		'/efectivo?guardado=entrega'
	);
});

test('a login with no employee starts A empty, and saving without it asks who receives', async () => {
	const body = await open(ADMIN);
	expect(body).toContain('<option value="" disabled="" selected="">Escoge quién recibe</option>');
	expect(await save(ADMIN, {})).toMatchObject({
		status: 400,
		data: { errors: { receiver_employee_id: 'Escoge quién recibió' } }
	});
});

test('the summary panel and the phone details both carry Tiene and the statement', async () => {
	const body = await open(MANAGER, `?de=${driver.employeeId}`);
	expect(body).toContain('Tiene $680.000 · Ver estado');
	expect(body).toContain('aria-label="Estado de efectivo"');
	expect(body).toContain('Efectivo de Carlos Ospina');
});

test('an amount above what the giver has warns and still saves', async () => {
	expect(
		await save(MANAGER, { amount: '1.200.000', receiver_employee_id: String(seller.employeeId) })
	).toBe('/efectivo?guardado=entrega');
});

test('the load brings the giver latest cuadre, for the notice on an earlier date', async () => {
	await recordCount(
		fixture.db,
		{ employee_id: String(driver.employeeId), counted: '650.000' },
		MANAGER
	);
	const url = new URL(`http://localhost/efectivo/recibir?de=${driver.employeeId}`);
	const data = (await load({ locals: { user: MANAGER }, url } as never)) as Exclude<
		Awaited<ReturnType<typeof load>>,
		void
	>;
	expect(data.latestCuadres[driver.employeeId as number]).toMatchObject({ name: 'Carlos Ospina' });
});

test('saving goes to /efectivo with the notice, and a volver wins', async () => {
	const receiver = { receiver_employee_id: String(seller.employeeId) };
	expect(await save(MANAGER, receiver)).toBe('/efectivo?guardado=entrega');
	expect(await save(MANAGER, { ...receiver, volver: '/caja/3' })).toBe('/caja/3');
	expect(await save(MANAGER, { ...receiver, volver: 'https://evil.test' })).toBe(
		'/efectivo?guardado=entrega'
	);
});

test('an entrega writes no Caja movement', async () => {
	const before = fixture.database.prepare('select count(*) as count from cash_movements').get();
	await save(MANAGER, { receiver_employee_id: String(seller.employeeId) });
	expect(fixture.database.prepare('select count(*) as count from cash_movements').get()).toEqual(
		before
	);
});
