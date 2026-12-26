import { isHttpError } from '@sveltejs/kit';
import type { DatabaseSync } from 'node:sqlite';
import { beforeEach, expect, onTestFinished, test, vi } from 'vitest';
import { addDays, getTodaysDate, getWeekStart } from '#lib/datetime.ts';
import type { Actor } from '../actor';
import { ADMIN, createFixture, DRIVER, MANAGER, SALES, WAREHOUSE } from '../db/fixture';
import { getMovement } from './cash';
import { recordCount } from './cash-handovers';
import { reportIncident } from './incidents';
import type { OrderStatus } from './orders';
import { openWeek, saveDraft } from './payroll';
import {
	getPaymentForm,
	getPayrollPaymentForm,
	getReceivablePaymentForm,
	recordPayment
} from './payments';

let db: D1Database;
let database: DatabaseSync;
let fixture: ReturnType<typeof createFixture>;
let CHAIRS: number;

beforeEach(async () => {
	fixture = createFixture();
	({ db, database } = fixture);
	CHAIRS = await fixture.product({ name: 'Silla Tiffany dorada', rental_price: '2500' });
});

// Total $1.173.600 (balance) plus a $200.000 deposit: Por cobrar $1.373.600.
async function newOrder(status: OrderStatus = 'DELIVERED', fields: object = {}): Promise<number> {
	const client = await fixture.contact({ full_name: 'Laura Restrepo' });
	return fixture.order({
		client_id: client,
		status,
		rental_days: 2,
		order_items: [{ product_id: CHAIRS, qty: 10, unit_price: 2500 }],
		transport_cost: 1_123_600,
		deposit_amount: 200_000,
		...fields
	});
}

function post(id: number, fields: Record<string, string>, actor: Actor = DRIVER) {
	const input = {
		pedido: String(id),
		mode: 'INSTALLMENT',
		payment_method: 'CASH',
		amount: '$100.000',
		movement_date: getTodaysDate(),
		...fields
	};
	return recordPayment(db, input, actor);
}

function movementsOf(id: number) {
	return database
		.prepare(
			`select concept, amount, payment_method, payee, created_by from cash_movements
			where entity_type = 'ORDER' and entity_id = ? order by id`
		)
		.all(id);
}

async function reportLost(orderId: number) {
	const items = [{ product_id: CHAIRS, qty: 2, outcome: 'LOST' }];
	const input = { order_id: String(orderId), incident_description: 'Se perdieron', items };
	expect(await reportIncident(db, input, DRIVER)).toMatchObject({ ok: true });
}

test('a Pago and a Depósito are two saves, each one row in the actor’s name', async () => {
	const id = await newOrder();
	expect(await post(id, { amount: '$1.173.600' }, DRIVER)).toMatchObject({ ok: true });
	expect(await post(id, { mode: 'SECURITY_DEPOSIT', amount: '$200.000' }, DRIVER)).toMatchObject({
		ok: true
	});
	expect(movementsOf(id)).toEqual([
		{
			concept: 'INSTALLMENT',
			amount: 1_173_600,
			payment_method: 'CASH',
			payee: 'Laura Restrepo',
			created_by: 'driver'
		},
		{
			concept: 'SECURITY_DEPOSIT',
			amount: 200_000,
			payment_method: 'CASH',
			payee: 'Laura Restrepo',
			created_by: 'driver'
		}
	]);
});

function collect(id: number, fields: Record<string, string>, actor: Actor = DRIVER) {
	const input = {
		pedido: String(id),
		mode: 'COLLECT',
		payment_method: 'CASH',
		saldo_amount: '$1.173.600',
		deposit_amount: '$200.000',
		movement_date: getTodaysDate(),
		...fields
	};
	return recordPayment(db, input, actor);
}

function datesOf(id: number) {
	return database
		.prepare(
			`select concept, movement_date, payment_method from cash_movements
			where entity_type = 'ORDER' and entity_id = ? order by id`
		)
		.all(id);
}

test('a Cobrar with both rows writes a Pago and a Depósito with one method and date, returning the Pago', async () => {
	const id = await newOrder();
	const saved = await collect(id, {});
	expect(saved).toMatchObject({ ok: true });
	expect(movementsOf(id)).toMatchObject([
		{ concept: 'INSTALLMENT', amount: 1_173_600, payee: 'Laura Restrepo', created_by: 'driver' },
		{ concept: 'SECURITY_DEPOSIT', amount: 200_000, payee: 'Laura Restrepo', created_by: 'driver' }
	]);
	const [pago, deposit] = datesOf(id) as { movement_date: string; payment_method: string }[];
	expect(pago.movement_date).toBe(deposit.movement_date);
	expect(pago.payment_method).toBe(deposit.payment_method);
	const first = database
		.prepare("select id from cash_movements where concept = 'INSTALLMENT'")
		.get() as { id: number };
	expect((saved as { id: number }).id).toBe(first.id);
});

test('a Cobrar row set to zero writes nothing for it, the Depósito alone returning its id', async () => {
	const id = await newOrder();
	const saved = await collect(id, { saldo_amount: '' });
	expect(movementsOf(id)).toMatchObject([{ concept: 'SECURITY_DEPOSIT', amount: 200_000 }]);
	const row = database.prepare('select id from cash_movements').get() as { id: number };
	expect(saved).toMatchObject({ ok: true, id: row.id });
	const other = await newOrder();
	await collect(other, { deposit_amount: '$0' });
	expect(movementsOf(other)).toMatchObject([{ concept: 'INSTALLMENT', amount: 1_173_600 }]);
});

test('a Cobrar with both rows at zero is refused, writing nothing', async () => {
	const id = await newOrder();
	expect(await collect(id, { saldo_amount: '', deposit_amount: '0' })).toMatchObject({
		ok: false,
		message: 'Escribe al menos un valor mayor que cero'
	});
	expect(movementsOf(id)).toEqual([]);
});

test('a Cobrar row above its pending is refused with the usual message, writing neither row', async () => {
	const id = await newOrder();
	expect(await collect(id, { saldo_amount: '$1.173.601' })).toMatchObject({
		ok: false,
		errors: { saldo_amount: 'Supera el saldo del pedido ($1.173.600).' }
	});
	expect(await collect(id, { deposit_amount: '$200.001' })).toMatchObject({
		ok: false,
		errors: { deposit_amount: 'Supera el depósito pendiente ($200.000).' }
	});
	expect(movementsOf(id)).toEqual([]);
});

test('a Cobrar follows the method rules and the Driver’s road window', async () => {
	const id = await newOrder();
	expect(await collect(id, { payment_method: 'OTHER', other_method: 'Canje' })).toMatchObject({
		ok: false,
		errors: { payment_method: 'Escoge «Efectivo» o «Transferencia»' }
	});
	const parked = await newOrder('CONFIRMED');
	expect(await collect(parked, {})).toMatchObject({ ok: false });
	expect(await collect(parked, {}, MANAGER)).toMatchObject({ ok: true });
	expect(movementsOf(parked)).toHaveLength(2);
});

test('a Cobrar on a billed order refuses a Saldo row, taking the deposit alone', async () => {
	const id = await newOrder();
	await fixture.receivable([id]);
	expect(await collect(id, {}, MANAGER)).toMatchObject({ ok: false });
	expect(movementsOf(id)).toEqual([]);
	expect(await collect(id, { saldo_amount: '' }, MANAGER)).toMatchObject({ ok: true });
	expect(movementsOf(id)).toMatchObject([{ concept: 'SECURITY_DEPOSIT', amount: 200_000 }]);
});

test('a Pago above the Saldo and a Depósito above the pending deposit are refused, writing nothing', async () => {
	const id = await newOrder();
	expect(await post(id, { amount: '$500.000', payment_method: 'TRANSFER' })).toMatchObject({
		ok: true
	});
	expect(movementsOf(id)).toMatchObject([{ concept: 'INSTALLMENT', amount: 500_000 }]);
	for (const actor of [DRIVER, SALES, MANAGER, ADMIN]) {
		expect(await post(id, { amount: '$673.601' }, actor)).toMatchObject({
			ok: false,
			errors: { amount: 'Supera el saldo del pedido ($673.600).' }
		});
		expect(await post(id, { mode: 'SECURITY_DEPOSIT', amount: '$200.001' }, actor)).toMatchObject({
			ok: false,
			errors: { amount: 'Supera el depósito pendiente ($200.000).' }
		});
	}
	expect(movementsOf(id)).toHaveLength(1);
});

test('a Pago is refused once the Saldo is settled, a Depósito once the deposit is in', async () => {
	const id = await newOrder();
	await post(id, { amount: '$1.173.600' });
	await post(id, { mode: 'SECURITY_DEPOSIT', amount: '$200.000' });
	expect(await post(id, { amount: '$1.000' })).toMatchObject({
		ok: false,
		message: 'Este pedido ya está pagado.'
	});
	expect(await post(id, { mode: 'SECURITY_DEPOSIT', amount: '$1.000' }, SALES)).toMatchObject({
		ok: false
	});
	expect(movementsOf(id)).toHaveLength(2);
});

test('Cobrar is in the road window for a Driver and in any status for the office', async () => {
	for (const status of ['CONFIRMED', 'PICKED', 'COMPLETED'] as const) {
		const id = await newOrder(status);
		expect(await post(id, {}, DRIVER)).toMatchObject({
			ok: false,
			message: 'Se registra solo con el pedido en ruta de entrega, entregado o en ruta de recogida.'
		});
		for (const actor of [SALES, MANAGER, ADMIN]) {
			expect(await post(id, {}, actor)).toMatchObject({ ok: true });
		}
	}
	for (const status of ['OUT_FOR_DELIVERY', 'DELIVERED', 'OUT_FOR_PICKUP'] as const) {
		expect(await post(await newOrder(status), {}, DRIVER)).toMatchObject({ ok: true });
	}
});

test('methods: a Driver is refused Otro, the office takes it with its text', async () => {
	const id = await newOrder();
	expect(
		await post(id, { payment_method: 'OTHER', other_method: 'Trueque' }, DRIVER)
	).toMatchObject({
		ok: false,
		errors: { payment_method: 'Escoge «Efectivo» o «Transferencia»' }
	});
	expect(await post(id, { payment_method: 'OTHER' }, SALES)).toMatchObject({
		ok: false,
		errors: { other_method: 'Escribe el medio de pago' }
	});
	expect(await post(id, { payment_method: 'OTHER', other_method: 'Trueque' }, SALES)).toMatchObject(
		{
			ok: true
		}
	);
	expect(await post(id, { payment_method: '' }, SALES)).toMatchObject({ ok: false });
});

test('a forged mode, method, amount or date is refused with the form’s own message', async () => {
	vi.useFakeTimers({ toFake: ['Date'] });
	onTestFinished(() => {
		vi.useRealTimers();
	});
	vi.setSystemTime(new Date('2026-08-08T15:00:00Z'));
	const id = await newOrder('DELIVERED');
	expect(await post(id, { mode: 'REFUND' })).toMatchObject({
		ok: false,
		message: 'Se registra solo con el pedido en ruta de recogida.'
	});
	expect(
		await post(id, { mode: 'CHARGE_INCIDENT', description: 'x', fee_source: 'NEW' })
	).toMatchObject({
		ok: false,
		message: 'El cobro por novedad necesita una novedad activa en el pedido.'
	});
	expect(await post(id, { mode: 'OTHER', concept: 'INSTALLMENT' })).toMatchObject({ ok: false });
	expect(await post(id, { mode: 'NOPE' })).toMatchObject({ ok: false });
	for (const actor of [DRIVER, SALES]) {
		expect(await post(id, { movement_date: '2026-08-09' }, actor)).toMatchObject({
			ok: false,
			errors: { movement_date: 'La fecha no puede ser futura' }
		});
		expect(await post(id, { movement_date: '' }, actor)).toMatchObject({
			ok: false,
			errors: { movement_date: 'Escribe la fecha' }
		});
	}
	expect(movementsOf(id)).toEqual([]);
});

test('only Manager and Admin post a future «Fecha»', async () => {
	vi.useFakeTimers({ toFake: ['Date'] });
	onTestFinished(() => {
		vi.useRealTimers();
	});
	vi.setSystemTime(new Date('2026-08-08T15:00:00Z'));
	const id = await newOrder('DELIVERED');
	for (const actor of [MANAGER, ADMIN]) {
		expect(await post(id, { movement_date: '2026-08-20' }, actor)).toMatchObject({ ok: true });
	}
	expect(movementsOf(id)).toHaveLength(2);
});

test('a billed order refuses a posted Pago and Otro concepto, for every role', async () => {
	const id = await newOrder('OUT_FOR_PICKUP');
	const issued = await fixture.receivable([id]);
	const message = `El pago va en la cuenta de cobro Nº ${issued}.`;
	for (const actor of [DRIVER, SALES, MANAGER, ADMIN]) {
		expect(await post(id, {}, actor)).toEqual({ ok: false, message, errors: {} });
	}
	const other = { mode: 'OTHER', concept: 'INSTALLMENT_REFUND' };
	for (const actor of [MANAGER, ADMIN]) {
		expect(await post(id, other, actor)).toEqual({ ok: false, message, errors: {} });
	}
	for (const actor of [DRIVER, SALES]) {
		await expect(post(id, other, actor)).rejects.toSatisfy((thrown) => isHttpError(thrown, 403));
	}
	expect(movementsOf(id)).toEqual([]);
});

const ROAD_AND_OFFICE: [string, Actor][] = [
	['driver', DRIVER],
	['sales', SALES],
	['manager', MANAGER],
	['admin', ADMIN]
];

test.each(ROAD_AND_OFFICE)(
	'a billed order takes, charges and gives back its deposit in parts, with receipts: %s',
	async (_name, actor) => {
		const id = await newOrder('OUT_FOR_PICKUP');
		await fixture.receivable([id]);
		await reportLost(id);
		const taken = await post(id, { mode: 'SECURITY_DEPOSIT', amount: '$200.000' }, actor);
		const charge = { mode: 'CHARGE_INCIDENT', description: 'Dos sillas perdidas' };
		const kept = { ...charge, fee_source: 'DEPOSIT', amount: '$50.000' };
		expect(await post(id, { ...kept, amount: '$200.001' }, actor)).toMatchObject({ ok: false });
		expect(await post(id, kept, actor)).toMatchObject({ ok: true });
		const paidNew = { ...charge, fee_source: 'NEW', amount: '$30.000' };
		expect(await post(id, paidNew, actor)).toMatchObject({ ok: true });
		const refund = { mode: 'REFUND', amount: '$100.000' };
		const returned = await post(id, refund, actor);
		expect(await post(id, { ...refund, amount: '$50.001' }, actor)).toMatchObject({
			ok: false,
			errors: { amount: 'Devuelve más del depósito recibido ($50.000).' }
		});
		expect(await post(id, { ...refund, amount: '$50.000' }, actor)).toMatchObject({ ok: true });
		expect(movementsOf(id).map(({ concept, amount }) => [concept, amount])).toEqual([
			['SECURITY_DEPOSIT', 200_000],
			['DEPOSIT_REFUND', -50_000],
			['DAMAGE_CHARGE', 50_000],
			['DAMAGE_CHARGE', 30_000],
			['DEPOSIT_REFUND', -100_000],
			['DEPOSIT_REFUND', -50_000]
		]);
		for (const saved of [taken, returned]) {
			const movement = saved.ok ? await getMovement(db, saved.id, MANAGER) : null;
			expect(movement?.receiptNumber).toEqual(expect.any(Number));
		}
	}
);

test('Devolver depósito: a Driver only at pickup, the office any time, never above the deposit in hand', async () => {
	const id = await newOrder('DELIVERED');
	await post(id, { mode: 'SECURITY_DEPOSIT', amount: '200.000' }, SALES);
	const refund = { mode: 'REFUND', amount: '$100.000' };
	expect(await post(id, refund, DRIVER)).toMatchObject({
		ok: false,
		message: 'Se registra solo con el pedido en ruta de recogida.'
	});
	expect(await post(id, refund, SALES)).toMatchObject({ ok: true });
	await fixture.advanceTo(id, 'OUT_FOR_PICKUP');
	for (const actor of [DRIVER, SALES, MANAGER, ADMIN]) {
		expect(await post(id, { ...refund, amount: '$100.001' }, actor)).toMatchObject({
			ok: false,
			errors: { amount: 'Devuelve más del depósito recibido ($100.000).' }
		});
	}
	expect(await post(id, { ...refund, payment_method: 'TRANSFER' }, DRIVER)).toMatchObject({
		ok: true
	});
	expect(movementsOf(id).slice(1)).toMatchObject([
		{ concept: 'DEPOSIT_REFUND', amount: -100_000, created_by: 'sales' },
		{
			concept: 'DEPOSIT_REFUND',
			amount: -100_000,
			payment_method: 'TRANSFER',
			created_by: 'driver'
		}
	]);
	expect(await post(id, refund, DRIVER)).toMatchObject({
		ok: false,
		message: 'No hay depósito por devolver.'
	});
});

test('Cobrar novedad needs an active novedad and a description', async () => {
	const id = await newOrder('OUT_FOR_PICKUP');
	const charge = { mode: 'CHARGE_INCIDENT', fee_source: 'NEW', description: '2 sillas rotas' };
	expect(await post(id, charge)).toMatchObject({
		ok: false,
		message: 'El cobro por novedad necesita una novedad activa en el pedido.'
	});
	await reportLost(id);
	expect(await post(id, { ...charge, description: '  ' })).toMatchObject({
		ok: false,
		errors: { description: 'Escribe qué se cobra' }
	});
	expect(await post(id, { ...charge, fee_source: '' })).toMatchObject({
		ok: false,
		errors: { fee_source: 'Escoge de dónde sale el cobro' }
	});
	expect(await post(id, charge, DRIVER)).toMatchObject({ ok: true });
	expect(movementsOf(id)).toMatchObject([
		{ concept: 'DAMAGE_CHARGE', amount: 100_000, payment_method: 'CASH', created_by: 'driver' }
	]);
});

test('«Retener del depósito» writes the retention pair with no method, capped at the deposit in hand', async () => {
	const id = await newOrder('OUT_FOR_PICKUP');
	await post(id, { mode: 'SECURITY_DEPOSIT', amount: '200.000' }, SALES);
	await reportLost(id);
	const retain = { mode: 'CHARGE_INCIDENT', fee_source: 'DEPOSIT', description: 'Sillas perdidas' };
	for (const actor of [DRIVER, SALES]) {
		expect(
			await post(id, { ...retain, payment_method: '', amount: '200.001' }, actor)
		).toMatchObject({
			ok: false,
			errors: {
				amount: 'Supera el depósito recibido ($200.000). Cobra el resto con «Dinero nuevo».'
			}
		});
	}
	expect(
		await post(id, { ...retain, payment_method: '', amount: '150.000' }, DRIVER)
	).toMatchObject({ ok: true });
	expect(movementsOf(id).slice(1)).toMatchObject([
		{ concept: 'DEPOSIT_REFUND', amount: -150_000, payment_method: 'OTHER' },
		{ concept: 'DAMAGE_CHARGE', amount: 150_000, payment_method: 'OTHER' }
	]);
	const rest = { ...retain, fee_source: 'NEW', amount: '$50.000' };
	expect(await post(id, rest, DRIVER)).toMatchObject({ ok: true });
});

test('Otro concepto is office only, each concept under today’s role rules', async () => {
	const id = await newOrder('DELIVERED');
	const other = (concept: string, extra: Record<string, string> = {}) => ({
		mode: 'OTHER',
		concept,
		...extra
	});
	expect(await post(id, other('INSTALLMENT'), DRIVER)).toMatchObject({ ok: false });
	for (const concept of ['INSTALLMENT', 'SECURITY_DEPOSIT']) {
		expect(await post(id, other(concept), SALES)).toMatchObject({ ok: false });
	}
	await expect(post(id, other('INSTALLMENT_REFUND'), SALES)).rejects.toSatisfy((thrown) =>
		isHttpError(thrown, 403)
	);
	expect(await post(id, other('INSTALLMENT_REFUND'), MANAGER)).toMatchObject({ ok: true });
	expect(await post(id, other('CARRIER_PAYMENT'), MANAGER)).toMatchObject({
		ok: false,
		message: 'Este pedido no tiene transportador.'
	});
	expect(await post(id, other('CANCELLATION_FEE', { fee_source: 'NEW' }), MANAGER)).toMatchObject({
		ok: false,
		message: 'Solo un pedido cancelado tiene cargo por cancelación.'
	});
	const amounts = movementsOf(id).map(({ concept, amount }) => [concept, amount]);
	expect(amounts).toEqual([['INSTALLMENT_REFUND', -100_000]]);
});

test('a «Nota» is the first nota of the first movement, and a blank one adds none', async () => {
	const id = await newOrder();
	const saved = await post(id, { notes: ' Pagó al recibir ' }, DRIVER);
	const blank = await post(id, { notes: '   ' }, DRIVER);
	if (!saved.ok || !blank.ok) {
		throw new Error('Not saved');
	}
	expect((await getMovement(db, saved.id, MANAGER))?.notes).toEqual([
		expect.objectContaining({ text: 'Pagó al recibir', author: 'driver' })
	]);
	expect((await getMovement(db, blank.id, MANAGER))?.notes).toEqual([]);
});

test('an order that does not exist or a role that never records', async () => {
	expect(await post(99, {})).toMatchObject({ ok: false, message: 'Ese pedido no existe.' });
	expect(await getPaymentForm(db, { pedido: 99 }, SALES)).toBeNull();
	const id = await newOrder();
	await expect(post(id, {}, WAREHOUSE)).rejects.toSatisfy((thrown) => isHttpError(thrown, 403));
	await expect(getPaymentForm(db, { pedido: id }, WAREHOUSE)).rejects.toSatisfy((thrown) =>
		isHttpError(thrown, 403)
	);
});

test('the form brings the saved accounts of the client and each carrier', async () => {
	const carrier = await fixture.contact({ full_name: 'Wilson Muñoz', labels: ['TRANSPORTER'] });
	await fixture.editContact(carrier, { bank_account: 'Cuenta Wilson' });
	const id = await newOrder('CONFIRMED', {
		pickup_attributes: {
			method: 'EXTERNAL_CARRIER',
			carrier_id: carrier,
			address_1: 'Calle 10 # 43-12',
			address_2: 'Salón',
			time: '08:00'
		}
	});
	const form = await getPaymentForm(db, { pedido: id }, MANAGER);
	expect(form?.options.carriers).toEqual([
		{ trip: 'PICKUP', name: 'Wilson Muñoz', bankAccount: 'Cuenta Wilson' }
	]);
});

async function billedPair() {
	const client = await fixture.contact({ full_name: 'Laura Restrepo' });
	const orders = [
		await fixture.order({
			client_id: client,
			order_items: [{ product_id: CHAIRS, qty: 10, unit_price: 2500 }]
		}),
		await fixture.order({
			client_id: client,
			order_items: [{ product_id: CHAIRS, qty: 20, unit_price: 2500 }]
		})
	];
	return { orders, id: await fixture.receivable(orders) };
}

function postCuenta(id: number, fields: Record<string, string>, actor: Actor = SALES) {
	return recordPayment(
		db,
		{
			cuenta: String(id),
			mode: 'RECEIVABLE',
			payment_method: 'CASH',
			amount: '$75.000',
			movement_date: getTodaysDate(),
			...fields
		},
		actor
	);
}

test('a cuenta de cobro is paid by Sales, Manager and Admin, one Pago on each order', async () => {
	for (const actor of [SALES, MANAGER, ADMIN]) {
		const { orders, id } = await billedPair();
		const result = await postCuenta(id, {}, actor);
		expect(result, actor.username).toMatchObject({ ok: true });
		const rows = database
			.prepare("select entity_id, amount from cash_movements where concept = 'INSTALLMENT'")
			.all()
			.filter((row) => orders.includes(Number(row.entity_id)));
		expect(rows).toEqual([
			{ entity_id: orders[0], amount: 25_000 },
			{ entity_id: orders[1], amount: 50_000 }
		]);
	}
});

test('a cuenta de cobro is refused to Driver and Warehouse by the service', async () => {
	const { id } = await billedPair();
	for (const actor of [DRIVER, WAREHOUSE]) {
		await expect(postCuenta(id, {}, actor)).rejects.toSatisfy((thrown) => isHttpError(thrown, 403));
		await expect(getReceivablePaymentForm(db, { cuenta: id }, actor)).rejects.toSatisfy((thrown) =>
			isHttpError(thrown, 403)
		);
	}
	expect(database.prepare('select count(*) as count from cash_movements').get()).toEqual({
		count: 0
	});
});

test('a cuenta de cobro takes only its whole balance and its own checks', async () => {
	const { id } = await billedPair();
	expect(await postCuenta(id, { amount: '$10.000' })).toMatchObject({
		ok: false,
		message: 'La cuenta de cobro se paga completa: $75.000.'
	});
	expect(await postCuenta(id, { amount: '$75.001' })).toMatchObject({
		ok: false,
		errors: { amount: 'La cuenta de cobro se paga completa: $75.000.' }
	});
	expect(await postCuenta(id, { movement_date: '2999-01-01' })).toMatchObject({
		ok: false,
		errors: { movement_date: 'La fecha no puede ser futura' }
	});
	expect(await postCuenta(999, {})).toMatchObject({ ok: false });
	const form = await getReceivablePaymentForm(db, { cuenta: id }, SALES);
	expect(form?.offer).toMatchObject({ ok: true, modes: [{ mode: 'RECEIVABLE', limit: 75_000 }] });
	await postCuenta(id, {});
	expect((await getReceivablePaymentForm(db, { cuenta: id }, SALES))?.offer).toMatchObject({
		ok: false,
		message: 'Esta cuenta de cobro ya está pagada.'
	});
	expect(await getReceivablePaymentForm(db, { cuenta: 999 }, SALES)).toBeNull();
});

async function savedRun() {
	const { employeeId } = await fixture.employee({
		roles: ['WAREHOUSE'],
		full_name: 'Ana Pérez',
		start: '2026-07-01'
	});
	const week = getWeekStart(getTodaysDate());
	const { draft } = (await openWeek(
		db,
		{ employeeId: Number(employeeId), week: addDays(week, -7) },
		MANAGER
	))!;
	const form = {
		employee_id: String(employeeId),
		period_start: addDays(week, -7),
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
	const saved = (await openWeek(
		db,
		{ employeeId: Number(employeeId), week: form.period_start },
		MANAGER
	))!.draft!;
	return { id: saved.runId!, netPay: saved.netPay, paymentDate: saved.paymentDate };
}

test("a payroll run's form names the employee and period, fixes the Neto and offers the employee's account", async () => {
	const run = await savedRun();
	const form = await getPayrollPaymentForm(db, { liquidacion: run.id }, MANAGER);
	expect(form).toMatchObject({
		run: {
			id: run.id,
			employeeName: 'Ana Pérez',
			netPay: run.netPay,
			paymentDate: run.paymentDate
		},
		offer: { ok: true, methods: ['CASH', 'TRANSFER', 'OTHER'] },
		today: getTodaysDate()
	});
	expect(await getPayrollPaymentForm(db, { liquidacion: 99 }, MANAGER)).toBeNull();
	await expect(getPayrollPaymentForm(db, { liquidacion: run.id }, SALES)).rejects.toSatisfy(
		(thrown) => isHttpError(thrown, 403)
	);
});

test('a paid run offers no payment', async () => {
	const run = await savedRun();
	await recordPayment(
		db,
		{
			liquidacion: run.id,
			net_pay: run.netPay,
			payment_method: 'CASH',
			movement_date: run.paymentDate
		},
		MANAGER
	);
	const form = await getPayrollPaymentForm(db, { liquidacion: run.id }, MANAGER);
	expect(form?.offer).toMatchObject({ ok: false, message: 'Esta liquidación ya se pagó.' });
});

test('the order and cuenta forms bring the actor’s latest cuadre, and none for a person without one', async () => {
	const driver = await fixture.employee({ roles: ['DRIVER'], full_name: 'Carlos Ospina' });
	const id = await newOrder('OUT_FOR_DELIVERY');
	expect((await getPaymentForm(db, { pedido: id }, driver))?.latestCuadre).toBeNull();
	expect(await post(id, { amount: '$100.000' }, driver)).toMatchObject({ ok: true });
	await recordCount(db, { employee_id: String(driver.employeeId), counted: '100.000' }, MANAGER);
	expect((await getPaymentForm(db, { pedido: id }, driver))?.latestCuadre).toEqual({
		name: 'Carlos Ospina',
		date: getTodaysDate(),
		sequence: expect.any(Number)
	});
	expect((await getPaymentForm(db, { pedido: id }, MANAGER))?.latestCuadre).toBeNull();
	const { id: cuenta } = await billedPair();
	expect((await getReceivablePaymentForm(db, { cuenta }, MANAGER))?.latestCuadre).toBeNull();
});
