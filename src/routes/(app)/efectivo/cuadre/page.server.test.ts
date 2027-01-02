import { isRedirect } from '@sveltejs/kit';
import { render } from 'svelte/server';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { Actor } from '#lib/server/actor.ts';
import { createFixture, MANAGER } from '#lib/server/db/fixture.ts';
import { useTestEnvironment } from '#lib/server/test-workers.ts';
import { actions, load } from './+page.server';
import Page from './+page.svelte';

type LoadData = Exclude<Awaited<ReturnType<typeof load>>, void>;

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
	await fixture.employee({ roles: ['WAREHOUSE'], full_name: 'Bodega Uno' });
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
	const url = new URL(`http://localhost/efectivo/cuadre${search}`);
	const data = (await load({ locals: { user }, url } as never)) as LoadData;
	return { data, body: render(Page, { props: { data, form: null } as never }).body };
}

async function save(user: Actor, fields: Record<string, string>) {
	const formData = new FormData();
	for (const [name, value] of Object.entries(fields)) {
		formData.set(name, value);
	}
	const request = new Request('http://localhost/efectivo/cuadre', {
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

test('only the manager and admin open or save a cuadre', async () => {
	await expect(open(driver)).rejects.toMatchObject({ status: 403 });
	await expect(open(seller)).rejects.toMatchObject({ status: 403 });
	await expect(save(seller, {})).rejects.toMatchObject({ status: 403 });
});

test('only drivers and Sales reps can be picked', async () => {
	const { data } = await open(MANAGER);
	expect(data.people.map((person: { name: string }) => person.name).sort()).toEqual([
		'Ana Restrepo',
		'Carlos Ospina'
	]);
});

test('with no one picked, only the picker shows', async () => {
	const { body } = await open(MANAGER);
	expect(body).toContain('Escoge a quién cuadrar');
	expect(body).not.toContain('Efectivo contado');
});

test('a picked person shows the Diferencia first, Tiene, the form and the full statement at the bottom', async () => {
	const { body } = await open(MANAGER, `?persona=${driver.employeeId}`);
	const order = [
		'Diferencia',
		'Tiene',
		'Efectivo contado',
		'Nota (opcional)',
		'Efectivo de Carlos Ospina'
	];
	const positions = order.map((label) => body.indexOf(label));
	expect(positions.every((position) => 0 <= position)).toBe(true);
	expect(positions).toEqual([...positions].sort((first, second) => first - second));
	expect(body).toContain('$680.000');
	expect(body).not.toContain('<details');
});

test('a saved cuadre goes to /efectivo with the notice, a volver wins, and the difference is saved', async () => {
	const fields = { employee_id: String(driver.employeeId), counted: '650.000' };
	expect(await save(MANAGER, fields)).toBe('/efectivo?guardado=cuadre');
	expect(await save(MANAGER, { ...fields, volver: '/caja' })).toBe('/caja');
	const marker = fixture.database
		.prepare("select attributes from cash_handovers where attributes like '%COUNT%' limit 1")
		.get() as { attributes: string };
	expect(JSON.parse(marker.attributes)).toMatchObject({ counted: 650000, difference: -30000 });
});

test('a cuadre with no count is refused with a field error', async () => {
	expect(await save(MANAGER, { employee_id: String(driver.employeeId) })).toMatchObject({
		status: 400,
		data: { errors: { counted: expect.any(String) } }
	});
});
