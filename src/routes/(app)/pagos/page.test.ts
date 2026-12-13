import { isHttpError, isRedirect } from '@sveltejs/kit';
import type { DatabaseSync } from 'node:sqlite';
import { render } from 'svelte/server';
import { beforeEach, expect, test, vi } from 'vitest';
import { getTodaysDate } from '$lib/datetime';
import type { Actor } from '$lib/server/actor';
import { ADMIN, createFixture, DRIVER, MANAGER, SALES, WAREHOUSE } from '$lib/server/db/fixture';
import { reportIncident } from '$lib/server/services/incidents';
import type { OrderStatus } from '$lib/server/services/orders';
import { withoutComments } from '$lib/test-html';
import { actions, load } from './+page.server';
import Page from './+page.svelte';
import type { PageData } from './$types';
import PaymentFields from './PaymentFields.svelte';

const state = vi.hoisted(() => ({ online: { current: true } }));
vi.mock('svelte/reactivity/window', () => ({ online: state.online }));

let db: D1Database;
let database: DatabaseSync;
let fixture: ReturnType<typeof createFixture>;
let CHAIRS: number;

beforeEach(async () => {
	state.online.current = true;
	fixture = createFixture();
	({ db, database } = fixture);
	CHAIRS = await fixture.product({ name: 'Silla Tiffany dorada', rental_price: '2500' });
});

async function newOrder(status: OrderStatus = 'DELIVERED'): Promise<number> {
	const client = await fixture.contact({ full_name: 'Laura Restrepo' });
	return fixture.order({
		client_id: client,
		status,
		rental_days: 2,
		order_items: [{ product_id: CHAIRS, qty: 10, unit_price: 2500 }],
		transport_cost: 1_123_600,
		deposit_amount: 200_000
	});
}

type Visit = { user: Actor; volver?: string | null };

function eventOf(
	id: number | string,
	{ user, volver = null }: Visit,
	body: Record<string, string> = {}
) {
	const url = new URL(`http://localhost/pagos?pedido=${id}`);
	if (null !== volver) {
		url.searchParams.set('volver', volver);
	}
	return {
		locals: { user },
		platform: { env: { DB: db } },
		request: new Request(url, { method: 'POST', body: new URLSearchParams(body) }),
		url
	};
}

async function formOf(id: number, user: Actor = DRIVER): Promise<string> {
	const data = await load(eventOf(id, { user }) as never);
	return withoutComments(render(Page, { props: { data, form: null } as never }).body);
}

async function thrownBy(run: () => unknown): Promise<unknown> {
	try {
		await run();
	} catch (error) {
		return error;
	}
	return null;
}

async function save(id: number, visit: Visit, body: Record<string, string>) {
	const fields = { payment_method: 'CASH', movement_date: getTodaysDate(), ...body };
	const run = () => actions.default(eventOf(id, visit, fields) as never);
	const thrown = await thrownBy(run);
	return isRedirect(thrown) ? thrown.location : (thrown ?? (await run()));
}

function inputOf(body: string, name: string): string {
	return new RegExp(`<input[^>]*name="${name}"[^>]*>`).exec(body)?.[0] ?? '';
}

test('Cobrar opens on Por cobrar and the hint says how the amount splits', async () => {
	const body = await formOf(await newOrder());
	expect(body).toContain('Cobrar o devolver');
	expect(inputOf(body, 'amount')).toContain('value="1.373.600"');
	expect(body).toContain('Se registra: Pago $1.173.600 + Depósito $200.000');
	expect(inputOf(body, 'mode')).toContain('value="COLLECT"');
	expect(body).not.toContain('¿Qué vas a registrar?');
	expect(body).toMatch(/name="payment_method"[^>]*value="CASH"[^>]*checked/);
	expect(body).not.toContain('value="OTHER"');
	const date = inputOf(body, 'movement_date');
	expect(date).toContain(`value="${getTodaysDate()}"`);
	expect(date).toContain(`max="${getTodaysDate()}"`);
});

test('the office gets the mode picker, Otro as a method and a future date', async () => {
	const id = await newOrder('CONFIRMED');
	const body = await formOf(id, MANAGER);
	expect(body).toContain('¿Qué vas a registrar?');
	for (const label of ['Cobrar', 'Otro concepto']) {
		expect(body).toContain(label);
	}
	expect(body).toContain('value="OTHER"');
	expect(inputOf(body, 'movement_date')).not.toContain('max=');
});

test('a Driver sees the «Efectivo por entregar» hint only with cash chosen, a Manager never', async () => {
	const hint = 'El efectivo queda en tu cuenta de «Efectivo por entregar»';
	const id = await newOrder();
	expect(await formOf(id, DRIVER)).toContain(hint);
	expect(await formOf(id, MANAGER)).not.toContain(hint);
});

test('Cobrar novedad shows the novedad, the two-row textarea and the sources', async () => {
	const id = await newOrder('OUT_FOR_PICKUP');
	await fixture.payment(id, { concept: 'SECURITY_DEPOSIT', amount: '200.000' });
	const items = [{ product_id: CHAIRS, qty: 2, outcome: 'LOST' }];
	await reportIncident(db, { order_id: id, incident_description: 'Perdidas', items }, DRIVER);
	const data = (await load(eventOf(id, { user: DRIVER }) as never)) as unknown as Extract<
		PageData,
		{ movementMode: null }
	>;
	const modes = 'ok' in data.offer && data.offer.ok ? data.offer.modes : [];
	const mode = modes.find((each) => 'CHARGE_INCIDENT' === each.mode);
	const props = {
		mode,
		money: data.order!.money,
		clientName: 'Laura Restrepo',
		options: data.options,
		today: data.today,
		hasCashTab: true,
		errors: {},
		activeIncidents: data.activeIncidents
	};
	const body = withoutComments(render(PaymentFields, { props: props as never }).body);
	expect(body).toContain('Novedad activa');
	expect(body).toContain('¿Qué se cobra?');
	expect(body).toMatch(/<textarea[^>]*name="description"[^>]*rows="2"/);
	expect(body).toContain('Retener del depósito');
	expect(body).toContain('Dinero nuevo');
});

test('a billed order explains itself, linking the cuenta for the office only', async () => {
	const id = await newOrder();
	const receivable = await fixture.receivable([id]);
	const message = `El pago va en la cuenta de cobro Nº ${receivable}.`;
	const office = await formOf(id, SALES);
	expect(office).toContain(message);
	expect(office).toContain(`/pagos?cuenta=${receivable}`);
	const road = await formOf(id, DRIVER);
	expect(road).toContain(message);
	expect(road).not.toContain('/cuentas-de-cobro/');
	expect(road).not.toContain('<form');
});

test('Cancelar and the close button go back to volver, an unknown one to the order’s detail', async () => {
	const id = await newOrder();
	const at = async (volver: string | null, user: Actor) =>
		(await load(eventOf(id, { user, volver }) as never)) as { volver: string };
	expect((await at(`/despachos/${id}?q=Laura`, DRIVER)).volver).toBe(`/despachos/${id}?q=Laura`);
	expect((await at(`/pedidos/${id}`, SALES)).volver).toBe(`/pedidos/${id}`);
	expect((await at('/caja', SALES)).volver).toBe(`/pedidos/${id}`);
	expect((await at('//evil.example', DRIVER)).volver).toBe(`/despachos/${id}`);
});

test('a missing or unknown order is a 404, WAREHOUSE a 403', async () => {
	const id = await newOrder();
	for (const missing of [null, 999]) {
		const thrown = await thrownBy(() => load(eventOf(missing ?? '', { user: SALES }) as never));
		expect(isHttpError(thrown) && 404 === thrown.status).toBe(true);
	}
	const forbidden = await thrownBy(() => load(eventOf(id, { user: WAREHOUSE }) as never));
	expect(isHttpError(forbidden) && 403 === forbidden.status).toBe(true);
});

test('saving Cobrar writes the Pago and the Depósito and returns to volver with the movement', async () => {
	const id = await newOrder();
	const body = { mode: 'COLLECT', amount: '$1.373.600', payment_method: 'TRANSFER' };
	const location = await save(id, { user: DRIVER, volver: `/despachos/${id}?q=Laura` }, body);
	const [first] = database
		.prepare("select id from cash_movements where entity_id = ? and concept = 'INSTALLMENT'")
		.all(id);
	expect(location).toBe(`/despachos/${id}?q=Laura&pago=${first.id}`);
	expect(
		database.prepare('select concept, amount from cash_movements where entity_id = ?').all(id)
	).toEqual([
		{ concept: 'INSTALLMENT', amount: 1_173_600 },
		{ concept: 'SECURITY_DEPOSIT', amount: 200_000 }
	]);
});

test('every mode saves for the actor the offer gives it, returning to Pedidos', async () => {
	const id = await newOrder('OUT_FOR_PICKUP');
	await fixture.payment(id, { concept: 'SECURITY_DEPOSIT', amount: '200.000' });
	const items = [{ product_id: CHAIRS, qty: 2, outcome: 'LOST' }];
	await reportIncident(db, { order_id: id, incident_description: 'Perdidas', items }, DRIVER);
	const saves: [Actor, Record<string, string>][] = [
		[SALES, { mode: 'COLLECT', amount: '500.000' }],
		[ADMIN, { mode: 'REFUND', amount: '50.000' }],
		[
			DRIVER,
			{ mode: 'CHARGE_INCIDENT', fee_source: 'DEPOSIT', description: 'Sillas', amount: '30.000' }
		],
		[MANAGER, { mode: 'OTHER', concept: 'INSTALLMENT_REFUND', amount: '10.000' }]
	];
	for (const [actor, fields] of saves) {
		const location = await save(id, { user: actor, volver: `/pedidos/${id}` }, fields);
		expect(location).toMatch(new RegExp(`^/pedidos/${id}\\?pago=\\d+$`));
	}
});

test('a forged post comes back as the form’s own message, writing nothing', async () => {
	const id = await newOrder('DELIVERED');
	const refused = await save(
		id,
		{ user: DRIVER, volver: null },
		{ mode: 'REFUND', amount: '10.000' }
	);
	expect(refused).toMatchObject({
		status: 400,
		data: { message: 'Se registra solo con el pedido en ruta de recogida.' }
	});
	const over = await save(
		id,
		{ user: DRIVER, volver: null },
		{ mode: 'COLLECT', amount: '$1.373.601' }
	);
	expect(over).toMatchObject({
		status: 400,
		data: { errors: { amount: 'Supera lo que hay por cobrar ($1.373.600).' } }
	});
	const future = await save(
		id,
		{ user: SALES, volver: null },
		{
			mode: 'COLLECT',
			amount: '10.000',
			movement_date: '2999-01-01'
		}
	);
	expect(future).toMatchObject({
		status: 400,
		data: { errors: { movement_date: 'La fecha no puede ser futura' } }
	});
	expect(database.prepare('select count(*) as count from cash_movements').get()).toEqual({
		count: 0
	});
});

test('an offline form disables its submit', async () => {
	state.online.current = false;
	const body = await formOf(await newOrder());
	expect(body).toMatch(
		/<button[^>]*disabled[^>]*type="submit"|<button[^>]*type="submit"[^>]*disabled/
	);
});

async function cuentaOf(): Promise<number> {
	const client = await fixture.contact({ full_name: 'Postobón S.A.' });
	const seed = {
		client_id: client,
		status: 'CONFIRMED' as const,
		order_items: [{ product_id: CHAIRS, qty: 10, unit_price: 2500 }]
	};
	const orders = [await fixture.order(seed), await fixture.order(seed)];
	return fixture.receivable(orders);
}

function cuentaEvent(id: number, user: Actor, body: Record<string, string> = {}) {
	const url = new URL(`http://localhost/pagos?cuenta=${id}`);
	return {
		locals: { user },
		platform: { env: { DB: db } },
		request: new Request(url, { method: 'POST', body: new URLSearchParams(body) }),
		url
	};
}

test('a cuenta de cobro opens the form on its whole balance, the amount locked', async () => {
	const id = await cuentaOf();
	const data = await load(cuentaEvent(id, SALES) as never);
	const body = withoutComments(render(Page, { props: { data, form: null } as never }).body);
	expect(body).toContain(`Cuenta de cobro Nº ${id}`);
	expect(inputOf(body, 'amount')).toContain('value="50.000"');
	expect(inputOf(body, 'amount')).toContain('readonly');
	expect((data as { volver: string }).volver).toBe(`/cuentas-de-cobro/${id}`);
});

test('a cuenta de cobro is a 403 for Driver and a 404 when missing', async () => {
	const id = await cuentaOf();
	const forbidden = await thrownBy(() => load(cuentaEvent(id, DRIVER) as never));
	expect(isHttpError(forbidden) && 403 === forbidden.status).toBe(true);
	const missing = await thrownBy(() => load(cuentaEvent(999, SALES) as never));
	expect(isHttpError(missing) && 404 === missing.status).toBe(true);
});

test('saving a cuenta de cobro returns to its detail with the movement', async () => {
	const id = await cuentaOf();
	const fields = { mode: 'COLLECT', payment_method: 'CASH', movement_date: getTodaysDate() };
	const body = { ...fields, amount: '$50.000' };
	const thrown = await thrownBy(() => actions.default(cuentaEvent(id, SALES, body) as never));
	expect(isRedirect(thrown) && thrown.location).toMatch(
		new RegExp(`^/cuentas-de-cobro/${id}\\?pago=\\d+$`)
	);
	expect(database.prepare('select count(*) as count from cash_movements').get()).toEqual({
		count: 2
	});
});
