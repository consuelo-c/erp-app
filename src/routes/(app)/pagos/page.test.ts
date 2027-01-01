import { isHttpError, isRedirect } from '@sveltejs/kit';
import type { DatabaseSync } from 'node:sqlite';
import { render } from 'svelte/server';
import { beforeEach, expect, test, vi } from 'vitest';
import { addDays, getTodaysDate, getWeekStart } from '#lib/datetime.ts';
import type { Actor } from '#lib/server/actor.ts';
import { ADMIN, createFixture, DRIVER, MANAGER, SALES, WAREHOUSE } from '#lib/server/db/fixture.ts';
import { useTestEnvironment } from '#lib/server/test-workers.ts';
import { recordCount } from '#lib/server/services/cash-handovers.ts';
import { saveIncident } from '#lib/server/services/incidents.ts';
import { openWeek, saveDraft } from '#lib/server/services/payroll.ts';
import type { OrderStatus } from '#lib/server/services/orders.ts';
import { withoutComments } from '#lib/test-html.ts';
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
	useTestEnvironment({ DB: fixture.db });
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

type Visit = { user: Actor; volver?: string | null; cobrar?: string | null };

function eventOf(
	id: number | string,
	{ user, volver = null, cobrar = null }: Visit,
	body: Record<string, string> = {}
) {
	const url = new URL(`http://localhost/pagos?pedido=${id}`);
	if (null !== cobrar) {
		url.searchParams.set('cobrar', cobrar);
	}
	if (null !== volver) {
		url.searchParams.set('volver', volver);
	}
	return {
		locals: { user },
		request: new Request(url, { method: 'POST', body: new URLSearchParams(body) }),
		url
	};
}

async function formOf(
	id: number,
	user: Actor = DRIVER,
	cobrar: string | null = null
): Promise<string> {
	const data = await load(eventOf(id, { user, cobrar }) as never);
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

test('with a saldo and a deposit pending the form opens on Cobrar, the Saldo chip picked and Valor filled', async () => {
	const body = await formOf(await newOrder());
	expect(body).toContain('Cobrar o devolver');
	expect(body).toContain('¿Qué vas a registrar?');
	expect(body).toMatch(/name="picked"[^>]*value="COLLECT"[^>]*checked/);
	expect(body).not.toContain('Depósito de garantía');
	expect(body).toContain('¿Qué cobras?');
	expect(body).toMatch(/name="collect"[^>]*value="INSTALLMENT"[^>]*checked/);
	expect(body).toContain('Saldo $1.173.600');
	expect(body).toContain('Depósito $200.000');
	expect(inputOf(body, 'mode')).toContain('value="INSTALLMENT"');
	expect(inputOf(body, 'amount')).toContain('value="1.173.600"');
	expect(body).not.toContain('saldo_amount');
	expect(body).not.toContain('deposit_amount');
	expect(body).toContain('Queda por cobrar: depósito $200.000');
	expect(body).toContain('Guardar $1.173.600');
	expect(body).not.toContain('Se registra');
	expect(body).toMatch(/name="payment_method"[^>]*value="CASH"[^>]*checked/);
	expect(body).not.toContain('value="OTHER"');
	const date = inputOf(body, 'movement_date');
	expect(date).toContain(`value="${getTodaysDate()}"`);
	expect(date).toContain(`max="${getTodaysDate()}"`);
});

test('reopened for the deposit, Cobrar picks the Depósito chip and fills Valor with it', async () => {
	const body = await formOf(await newOrder(), DRIVER, 'deposito');
	expect(body).toMatch(/name="collect"[^>]*value="SECURITY_DEPOSIT"[^>]*checked/);
	expect(inputOf(body, 'mode')).toContain('value="SECURITY_DEPOSIT"');
	expect(inputOf(body, 'amount')).toContain('value="200.000"');
	expect(body).toContain('Queda por cobrar: saldo $1.173.600');
	expect(body).toContain('Guardar $200.000');
});

test('with only the deposit pending Cobrar shows the one Depósito chip, picked and filled', async () => {
	const id = await newOrder();
	await fixture.payment(id, { concept: 'INSTALLMENT', amount: '1.173.600' });
	const body = await formOf(id, DRIVER, 'saldo');
	expect(body).toMatch(/name="picked"[^>]*value="COLLECT"[^>]*checked/);
	expect(body).toContain('¿Qué cobras?');
	expect(body).toMatch(/name="collect"[^>]*value="SECURITY_DEPOSIT"[^>]*checked/);
	expect(body).toContain('Depósito $200.000');
	expect(body).not.toContain('value="INSTALLMENT"');
	expect(body).not.toContain('Queda por cobrar');
	expect(inputOf(body, 'mode')).toContain('value="SECURITY_DEPOSIT"');
	expect(inputOf(body, 'amount')).toContain('value="200.000"');
	expect(body).toContain('Guardar $200.000');
});

test('with nothing pending and a deposit due back the form opens on Devolver depósito, prefilled', async () => {
	const id = await newOrder('OUT_FOR_PICKUP');
	await fixture.payment(id, { concept: 'INSTALLMENT', amount: '1.173.600' });
	await fixture.payment(id, { concept: 'SECURITY_DEPOSIT', amount: '200.000' });
	const body = await formOf(id, SALES);
	expect(body).not.toContain('value="COLLECT"');
	expect(body).toMatch(/name="picked"[^>]*value="REFUND"[^>]*checked/);
	expect(inputOf(body, 'mode')).toContain('value="REFUND"');
	expect(inputOf(body, 'amount')).toContain('value="200.000"');
});

test('the office gets the mode picker, Otro as a method and a future date', async () => {
	const id = await newOrder('CONFIRMED');
	const body = await formOf(id, MANAGER);
	expect(body).toContain('¿Qué vas a registrar?');
	for (const label of ['Cobrar', 'Otro concepto']) {
		expect(body).toContain(label);
	}
	expect(body).toMatch(/class="choice__options choice__bar/);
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
	const items = [
		{ product_id: CHAIRS, qty: 2, outcome: 'LOST', responsible: 'CLIENT' },
		{ product_id: CHAIRS, qty: 1, outcome: 'DIRTY', responsible: 'COMPANY' }
	];
	await saveIncident(db, { order_id: id, incident_description: 'Perdidas', items }, MANAGER);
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
		latestCuadre: null,
		errorOf: () => undefined,
		activeIncidents: data.activeIncidents
	};
	const body = withoutComments(render(PaymentFields, { props: props as never }).body);
	expect(body).toContain('Novedad activa');
	expect(body).toContain('2 × Silla Tiffany dorada · Perdido · Responsable: Cliente');
	expect(body).toContain('1 × Silla Tiffany dorada · Sucio · Responsable: La empresa');
	expect(body).toContain('¿Qué se cobra?');
	expect(body).toMatch(/<textarea[^>]*name="description"[^>]*rows="3"/);
	expect(body).toContain('Retener del depósito');
	expect(body).toContain('Dinero nuevo');
});

test('a billed order with nothing to record explains itself, linking the cuenta for the office only', async () => {
	const id = await newOrder();
	await fixture.payment(id, { concept: 'SECURITY_DEPOSIT', amount: '200.000' });
	const receivable = await fixture.receivable([id]);
	const message = `El pago va en la cuenta de cobro Nº ${receivable}.`;
	const road = await formOf(id, DRIVER);
	expect(road).toContain(message);
	expect(road).not.toContain('/pagos?cuenta=');
	expect(road).not.toContain('<form');
	await fixture.payment(id, { mode: 'REFUND', concept: 'DEPOSIT_REFUND', amount: '200.000' });
	const office = await formOf(id, SALES);
	expect(office).toContain(message);
	expect(office).toContain(`/pagos?cuenta=${receivable}`);
	expect(office).not.toContain('<form');
});

test('a billed order with its deposit pending opens on it, the cuenta linked for the office only', async () => {
	const id = await newOrder();
	const receivable = await fixture.receivable([id]);
	const office = await formOf(id, SALES);
	const road = await formOf(id, DRIVER);
	for (const body of [office, road]) {
		expect(body).toContain('¿Qué vas a registrar?');
		expect(body).toContain('¿Qué cobras?');
		expect(body).toMatch(/name="collect"[^>]*value="SECURITY_DEPOSIT"[^>]*checked/);
		expect(body).not.toContain('value="INSTALLMENT"');
		expect(inputOf(body, 'mode')).toContain('value="SECURITY_DEPOSIT"');
		expect(inputOf(body, 'amount')).toContain('value="200.000"');
	}
	expect(office).toContain(`Cuenta de cobro Nº ${receivable} · Depósito recibido $0`);
	expect(office).toContain(`/pagos?cuenta=${receivable}`);
	expect(road).not.toContain('/pagos?cuenta=');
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

function movementIdOf(id: number, concept: string): number {
	const [row] = database
		.prepare('select id from cash_movements where entity_id = ? and concept = ? order by id desc')
		.all(id, concept);
	return row.id as number;
}

test('saving the Saldo with the deposit pending reopens Cobrar on the Depósito, keeping volver', async () => {
	const id = await newOrder();
	const volver = `/despachos/${id}?q=Laura`;
	const visit = { user: DRIVER, volver };
	const pago = { mode: 'INSTALLMENT', amount: '$1.173.600', payment_method: 'TRANSFER' };
	const reopened = new URLSearchParams({ pedido: String(id), cobrar: 'deposito', volver });
	expect(await save(id, visit, pago)).toBe(`/pagos?${reopened}`);
	const deposit = { mode: 'SECURITY_DEPOSIT', amount: '$200.000', payment_method: 'CASH' };
	const location = await save(id, { ...visit, cobrar: 'deposito' }, deposit);
	expect(location).toBe(`/despachos/${id}?q=Laura&pago=${movementIdOf(id, 'SECURITY_DEPOSIT')}`);
	expect(
		database
			.prepare('select concept, amount, payment_method from cash_movements where entity_id = ?')
			.all(id)
	).toEqual([
		{ concept: 'INSTALLMENT', amount: 1_173_600, payment_method: 'TRANSFER' },
		{ concept: 'SECURITY_DEPOSIT', amount: 200_000, payment_method: 'CASH' }
	]);
});

test('saving the Depósito with part of the saldo still pending reopens Cobrar on the Saldo', async () => {
	const id = await newOrder();
	const visit = { user: DRIVER, volver: `/despachos/${id}` };
	await save(id, visit, { mode: 'INSTALLMENT', amount: '$1.000.000' });
	const reopened = new URLSearchParams({
		pedido: String(id),
		cobrar: 'saldo',
		volver: `/despachos/${id}`
	});
	expect(await save(id, visit, { mode: 'SECURITY_DEPOSIT', amount: '$200.000' })).toBe(
		`/pagos?${reopened}`
	);
	expect(await formOf(id, DRIVER, 'saldo')).toContain('Guardar $173.600');
});

test('saving the only concept pending goes back to volver with the movement', async () => {
	const id = await newOrder();
	await fixture.payment(id, { concept: 'SECURITY_DEPOSIT', amount: '200.000' });
	const location = await save(
		id,
		{ user: DRIVER, volver: `/despachos/${id}` },
		{ mode: 'INSTALLMENT', amount: '$500.000' }
	);
	expect(location).toBe(`/despachos/${id}?pago=${movementIdOf(id, 'INSTALLMENT')}`);
});

test('a refused Cobrar comes back as the form’s own messages, writing nothing', async () => {
	const id = await newOrder();
	const refusals = [
		[{ mode: 'INSTALLMENT', amount: '' }, 'Escribe un valor mayor que cero'],
		[{ mode: 'INSTALLMENT', amount: '$1.173.601' }, 'Supera el saldo del pedido ($1.173.600).'],
		[{ mode: 'SECURITY_DEPOSIT', amount: '$200.001' }, 'Supera el depósito pendiente ($200.000).']
	] as const;
	for (const [fields, message] of refusals) {
		const result = (await save(id, { user: DRIVER }, fields)) as {
			status: number;
			data: { errors: Record<string, string> };
		};
		expect(result.status).toBe(400);
		expect(result.data.errors.amount).toBe(message);
	}
	expect(database.prepare('select * from cash_movements where entity_id = ?').all(id)).toEqual([]);
});

test('every mode saves for the actor the offer gives it, returning to Pedidos', async () => {
	const id = await newOrder('OUT_FOR_PICKUP');
	await fixture.payment(id, { concept: 'SECURITY_DEPOSIT', amount: '200.000' });
	const items = [{ product_id: CHAIRS, qty: 2, outcome: 'LOST' }];
	await saveIncident(db, { order_id: id, incident_description: 'Perdidas', items }, DRIVER);
	const saves: [Actor, Record<string, string>][] = [
		[SALES, { mode: 'INSTALLMENT', amount: '500.000' }],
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
		{ mode: 'INSTALLMENT', amount: '$1.173.601' }
	);
	expect(over).toMatchObject({
		status: 400,
		data: { errors: { amount: 'Supera el saldo del pedido ($1.173.600).' } }
	});
	const overDeposit = await save(
		id,
		{ user: DRIVER, volver: null },
		{ mode: 'SECURITY_DEPOSIT', amount: '$200.001' }
	);
	expect(overDeposit).toMatchObject({
		status: 400,
		data: { errors: { amount: 'Supera el depósito pendiente ($200.000).' } }
	});
	const future = await save(
		id,
		{ user: SALES, volver: null },
		{
			mode: 'INSTALLMENT',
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
	const fields = { mode: 'RECEIVABLE', payment_method: 'CASH', movement_date: getTodaysDate() };
	const body = { ...fields, amount: '$50.000' };
	const thrown = await thrownBy(() => actions.default(cuentaEvent(id, SALES, body) as never));
	expect(isRedirect(thrown) && thrown.location).toMatch(
		new RegExp(`^/cuentas-de-cobro/${id}\\?pago=\\d+$`)
	);
	expect(database.prepare('select count(*) as count from cash_movements').get()).toEqual({
		count: 2
	});
});

async function payrollRun() {
	const { employeeId } = await fixture.employee({
		roles: ['WAREHOUSE'],
		full_name: 'Ana Pérez',
		start: '2026-07-01',
		salary_bank_account: 'Bancolombia ahorros 0123-456789-01'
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
	const saved = (await openWeek(db, { employeeId: Number(employeeId), week }, MANAGER))!.draft!;
	return { id: saved.runId!, netPay: saved.netPay, paymentDate: saved.paymentDate, week };
}

function inputWithId(body: string, id: string): string {
	return new RegExp(`<input[^>]*id="${id}"[^>]*>`).exec(body)?.[0] ?? '';
}

function payrollEvent(id: number | string, user: Actor, body: Record<string, string> = {}) {
	const url = new URL(`http://localhost/pagos?liquidacion=${id}`);
	return {
		locals: { user },
		request: new Request(url, { method: 'POST', body: new URLSearchParams(body) }),
		url
	};
}

test('a liquidación opens the form: employee and period, Neto fixed, Nómina fixed, account and date pre-filled', async () => {
	const run = await payrollRun();
	const data = await load(payrollEvent(run.id, MANAGER) as never);
	const body = withoutComments(render(Page, { props: { data, form: null } as never }).body);
	expect(body).toContain('Ana Pérez');
	expect(body).toContain(`semana`);
	expect(inputWithId(body, 'concept')).toContain('value="Pago de nómina"');
	expect(inputWithId(body, 'concept')).toContain('readonly');
	expect(inputWithId(body, 'payee')).toContain('value="Ana Pérez"');
	expect(inputWithId(body, 'payee')).toContain('readonly');
	expect(inputWithId(body, 'amount')).toContain('readonly');
	expect(body).toContain(`name="net_pay" value="${run.netPay}"`);
	expect(inputOf(body, 'bank_account')).toContain('value="Bancolombia ahorros 0123-456789-01"');
	expect(inputOf(body, 'movement_date')).toContain(`value="${run.paymentDate}"`);
	expect((data as { volver: string }).volver).toBe(`/nomina/${run.id}`);
});

test('a liquidación is a 403 for Sales and a 404 when missing', async () => {
	const run = await payrollRun();
	const forbidden = await thrownBy(() => load(payrollEvent(run.id, SALES) as never));
	expect(isHttpError(forbidden) && 403 === forbidden.status).toBe(true);
	const missing = await thrownBy(() => load(payrollEvent(999, MANAGER) as never));
	expect(isHttpError(missing) && 404 === missing.status).toBe(true);
});

test('saving a liquidación pays it and returns to it, with the movement for «Pago registrado»', async () => {
	const run = await payrollRun();
	const body = {
		net_pay: String(run.netPay),
		payment_method: 'TRANSFER',
		bank_account: 'Nequi 300 123 4567',
		movement_date: run.paymentDate,
		notes: 'Pagado hoy'
	};
	const thrown = await thrownBy(() =>
		actions.default(payrollEvent(run.id, MANAGER, body) as never)
	);
	expect(isRedirect(thrown) && thrown.location).toBe(`/nomina/${run.id}?pago=1`);
	expect(database.prepare('select status from payroll_runs').get()).toEqual({ status: 'PAID' });
});

test('a liquidación whose Neto changed is refused with the form’s message, writing nothing', async () => {
	const run = await payrollRun();
	const body = {
		net_pay: String(run.netPay + 1),
		payment_method: 'CASH',
		movement_date: run.paymentDate
	};
	const result = await actions.default(payrollEvent(run.id, MANAGER, body) as never);
	expect(result).toMatchObject({
		status: 400,
		data: { message: 'La liquidación cambió; revísala y paga de nuevo' }
	});
	expect(database.prepare('select count(*) as count from cash_movements').get()).toEqual({
		count: 0
	});
});

test('the order form load brings the actor’s latest cuadre for the date warning', async () => {
	const driver = await fixture.employee({ roles: ['DRIVER'], full_name: 'Carlos Ospina' });
	const id = await newOrder('OUT_FOR_DELIVERY');
	const before = await load(eventOf(id, { user: driver }) as never);
	expect(before).toMatchObject({ latestCuadre: null });
	await fixture.paymentAs(id, driver, {
		concept: 'INSTALLMENT',
		payment_method: 'CASH',
		amount: '100.000',
		movement_date: getTodaysDate()
	});
	await recordCount(db, { employee_id: String(driver.employeeId), counted: '100.000' }, MANAGER);
	const after = await load(eventOf(id, { user: driver }) as never);
	expect(after).toMatchObject({
		latestCuadre: { name: 'Carlos Ospina', date: getTodaysDate() }
	});
});
