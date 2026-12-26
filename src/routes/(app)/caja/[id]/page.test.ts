import { isHttpError } from '@sveltejs/kit';
import { withoutComments } from '#lib/test-html.ts';
import { render } from 'svelte/server';
import { beforeEach, expect, test, vi } from 'vitest';
import { ADMIN, createFixture, MANAGER, SALES, WAREHOUSE, DRIVER } from '#lib/server/db/fixture.ts';
import { useTestEnvironment } from '#lib/server/test-workers.ts';
import {
	editMovement,
	getMovement,
	movementStatements,
	recordMovement,
	recordOffset
} from '#lib/server/services/cash.ts';
import { getTodaysDate } from '#lib/datetime.ts';
import { openWeek, payRun, saveDraft } from '#lib/server/services/payroll.ts';
import { getReceivableDetail, recordReceivablePayment } from '#lib/server/services/receivables.ts';
import { actions, load } from './+page.server';
import Page from './+page.svelte';

const state = vi.hoisted(() => ({ page: { url: new URL('http://localhost/caja/1') } }));
vi.mock('$app/state', () => state);

let db: D1Database;
let fixture: ReturnType<typeof createFixture>;

beforeEach(async () => {
	fixture = createFixture();
	useTestEnvironment({ DB: fixture.db });
	({ db } = fixture);
	const expense = {
		direction: 'OUT',
		description: 'Compra de jabón y desinfectante',
		payee: 'Almacén Éxito Laureles',
		payment_method: 'CASH',
		amount: '$48.500',
		movement_date: '2026-10-20',
		notes: ''
	};
	await recordMovement(db, expense, MANAGER);
});

const cookies = { get: () => undefined, set: () => {}, delete: () => {} };

function eventFor(fields: object = {}, { user = MANAGER, id = '1' } = {}) {
	const body = new URLSearchParams(fields as Record<string, string>);
	return {
		cookies,
		locals: { user },
		params: { id },
		url: new URL(`http://localhost/caja/${id}`),
		request: new Request(`http://localhost/caja/${id}?/agregarNota`, { method: 'POST', body })
	};
}

async function screenOf(form: unknown = null, user = MANAGER, id = '1'): Promise<string> {
	const data = await load(eventFor({}, { user, id }) as never);
	return withoutComments(render(Page, { props: { data, form } as never }).body);
}

test("the movement's detail has «Agregar nota» in its «…» and «Notas internas» after the detail list", async () => {
	const empty = await screenOf();
	expect(empty).toContain('Notas internas (0)');
	const added = await actions.agregarNota(eventFor({ text: 'Con IVA' }) as never);
	expect(added).toEqual({ noteAdded: true });
	const html = await screenOf(added);
	expect(html).toContain('Notas internas (1)');
	expect(html).toMatch(/Con IVA[\s\S]*manager · [^<]*·\s*<button[^>]*>\s*Cambiar/);
	const list = html.indexOf('class="detail-list"');
	expect(list).toBeGreaterThan(-1);
	expect(html.indexOf('Notas internas', list)).toBeGreaterThan(list);
	expect(html).not.toContain('name="id"');
});

test("a blank nota is the dialog's message; a nota is changed by its author", async () => {
	expect(await actions.agregarNota(eventFor({ text: ' ' }) as never)).toMatchObject({
		status: 400,
		data: { addNoteMessage: 'Escribe la nota' }
	});
	await actions.agregarNota(eventFor({ text: 'Con IVA' }) as never);
	const [note] = (await getMovement(db, 1, MANAGER))?.notes ?? [];
	const changed = { note_id: String(note.id), text: 'Con IVA del 19%' };
	expect(await actions.cambiarNota(eventFor(changed) as never)).toEqual({ noteChanged: true });
	expect((await getMovement(db, 1, MANAGER))?.notes[0].text).toBe('Con IVA del 19%');
});

test('the warehouse and the driver never open a movement or add its notas; a missing one is a 404', async () => {
	for (const user of [WAREHOUSE, DRIVER]) {
		for (const call of [load, actions.agregarNota]) {
			const thrown = Promise.resolve().then(() =>
				call(eventFor({ text: 'Nota' }, { user }) as never)
			);
			expect(isHttpError(await thrown.catch((error: unknown) => error), 403)).toBe(true);
		}
	}
	expect((await getMovement(db, 1, MANAGER))?.notes).toEqual([]);
	const missing = Promise.resolve().then(() => load(eventFor({}, { id: '9' }) as never));
	const thrown = await missing.catch((error: unknown) => error);
	expect(isHttpError(thrown, 404) && thrown.body.message).toBe('Ese movimiento no existe');
});

test('a movement just recorded says so and offers its receipt; one just edited says so', async () => {
	state.page.url = new URL('http://localhost/caja/1?aviso=registrado');
	const recorded = await screenOf();
	expect(recorded).toContain('Movimiento registrado con éxito');
	expect(recorded).toMatch(
		/<a[^>]*href="\/caja\/comprobante\?movimiento=1"[^>]*>\s*Imprimir comprobante de egreso/
	);
	state.page.url = new URL('http://localhost/caja/1?aviso=editado');
	expect(await screenOf()).toContain('Movimiento editado con éxito');
	state.page.url = new URL('http://localhost/caja/1');
});

test("the movement's «…» offers «Editar»; once edited, its detail says who edited it and when", async () => {
	const before = await screenOf();
	expect(before).toContain('href="/pagos?movimiento=1&amp;modo=editar"');
	expect(before).toContain('href="/caja/comprobante?movimiento=1"');
	expect(before).not.toContain('Editado ·');
	const edit = {
		id: '1',
		payment_method: 'CASH',
		amount: '$48.000',
		movement_date: '2026-10-20',
		description: 'Compra de jabón y desinfectante',
		payee: 'Almacén Éxito Laureles',
		reason: 'Era otro valor'
	};
	expect(await editMovement(db, edit, ADMIN)).toMatchObject({ ok: true });
	expect(await screenOf()).toMatch(/Editado · admin · [^<]*\d/);
});

test('«Registrar movimiento contrario» and «Ver origen» are in the «…», never buttons below the detail', async () => {
	const html = await screenOf();
	expect(html).toMatch(
		/<a[^>]*href="\/pagos\?movimiento=1&amp;modo=corregir"[^>]*>[\s\S]*?Registrar movimiento contrario/
	);
	expect(html).not.toContain('screen__action');
	const orderId = await fixture.order();
	const paymentId = await fixture.payment(orderId);
	const payment = withoutComments(
		render(Page, {
			props: { data: await load(eventFor({}, { id: String(paymentId) }) as never) } as never
		}).body
	);
	expect(payment).toMatch(
		new RegExp(`<a[^>]*href="/pedidos/${orderId}\\?[^"]*"[^>]*>[\\s\\S]*?Ver origen`)
	);
	expect(payment).not.toContain('screen__action');
});

test('a corrected movement greys «Registrar movimiento contrario» with its reason', async () => {
	const correction = {
		reverses_id: '1',
		description: 'Corrige el comprobante',
		payee: 'Almacén Éxito Laureles',
		payment_method: 'CASH',
		movement_date: '2026-10-21',
		notes: ''
	};
	expect(await recordOffset(db, correction, MANAGER)).toMatchObject({ ok: true });
	const html = await screenOf();
	expect(html).toMatch(
		/<button[^>]*disabled[^>]*>[\s\S]*?Registrar movimiento contrario[\s\S]*?<small[^>]*>Ese movimiento ya tiene su movimiento contrario\.<\/small>/
	);
	expect(html).not.toContain('modo=corregir');
});

test('SALES opens a movement and adds its notas, but never edits, offsets or prints a standalone one', async () => {
	const html = await screenOf(null, SALES);
	expect(html).toContain('Notas internas (0)');
	expect(html).toContain('Agregar nota');
	expect(html).not.toMatch(/modo=editar|modo=corregir|\/caja\/comprobante|«Editar» corrige/);
	expect(await actions.agregarNota(eventFor({ text: 'Visto' }, { user: SALES }) as never)).toEqual({
		noteAdded: true
	});
	const paymentId = await fixture.payment(await fixture.order());
	const payment = await screenOf(null, SALES, String(paymentId));
	expect(payment).toContain(`href="/caja/comprobante?movimiento=${paymentId}"`);
	expect(payment).toContain('Ver origen');
});

async function thrownBy(call: () => unknown): Promise<unknown> {
	return Promise.resolve()
		.then(call)
		.catch((error: unknown) => error);
}

test("SALES never opens a payroll movement nor writes its notas: it's a 404, as a missing one", async () => {
	const payroll = {
		concept: 'PAYROLL',
		payment_method: 'TRANSFER',
		amount: -480000,
		movement_date: '2026-10-17',
		entity_type: 'PAYROLL_RUN',
		entity_id: 1,
		attributes: {}
	} as const;
	await db.batch(movementStatements(db, MANAGER, payroll));
	await actions.agregarNota(eventFor({ text: 'Pagado' }, { id: '2' }) as never);
	const [note] = (await getMovement(db, 2, MANAGER))?.notes ?? [];
	const calls = [
		() => load(eventFor({}, { user: SALES, id: '2' }) as never),
		() => actions.agregarNota(eventFor({ text: 'Visto' }, { user: SALES, id: '2' }) as never),
		() =>
			actions.cambiarNota(
				eventFor({ note_id: String(note.id), text: 'Otro' }, { user: SALES, id: '2' }) as never
			),
		() => actions.agregarNota(eventFor({ text: 'Nota' }, { id: '9' }) as never)
	];
	for (const call of calls) {
		const thrown = await thrownBy(call);
		expect(isHttpError(thrown, 404) && thrown.body.message).toBe('Ese movimiento no existe');
	}
	expect((await getMovement(db, 2, MANAGER))?.notes).toMatchObject([{ text: 'Pagado' }]);
	expect(await screenOf(null, MANAGER, '2')).toContain('Pagado');
});

test('a PAYROLL movement links to its Nómina slip instead of printing a comprobante', async () => {
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime(new Date('2026-10-17T17:00:00Z'));
	const { employeeId } = await fixture.employee({
		roles: ['WAREHOUSE'],
		full_name: 'Ana Pérez',
		start: '2026-07-01'
	});
	const week = '2026-10-12';
	const { draft } = (await openWeek(db, { employeeId: Number(employeeId), week }, MANAGER))!;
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
	const saved = (await openWeek(db, { employeeId: Number(employeeId), week }, MANAGER))!.draft!;
	await payRun(
		db,
		{
			liquidacion: String(saved.runId),
			net_pay: String(saved.netPay),
			payment_method: 'CASH',
			movement_date: '2026-10-17'
		},
		MANAGER
	);
	vi.useRealTimers();
	const html = await screenOf(null, MANAGER, '2');
	expect(html).toMatch(
		new RegExp(
			`<a[^>]*href="/nomina/${saved.runId}/comprobante"[^>]*>[\\s\\S]*?Ver comprobante de nómina`
		)
	);
	expect(html).not.toContain('Imprimir comprobante de egreso');
	expect(html).not.toContain('/caja/comprobante');
});

test('the Pedido and Cuenta de cobro rows link to the order and the cuenta, for every Caja reader', async () => {
	const orderId = await fixture.order();
	const paymentId = await fixture.payment(orderId, { amount: '5.000' });
	const receivableId = await fixture.receivable([orderId]);
	const payment = {
		id: String(receivableId),
		payment_method: 'CASH',
		amount: String((await getReceivableDetail(db, receivableId, MANAGER))?.balance),
		movement_date: getTodaysDate()
	};
	const paid = await recordReceivablePayment(db, payment, MANAGER);
	const billedId = paid.ok ? String(paid.id) : '';
	for (const user of [ADMIN, MANAGER, SALES]) {
		const html = await screenOf(null, user, String(paymentId));
		expect(html).toMatch(
			new RegExp(
				`<span>Pedido</span>\\s*<span><a href="/pedidos/${orderId}\\?volver=[^"]*">#${orderId}</a>`
			)
		);
		const billed = await screenOf(null, user, billedId);
		expect(billed).toMatch(
			new RegExp(
				`<span>Cuenta de cobro</span>\\s*<span><a href="/cuentas-de-cobro/${receivableId}\\?volver=[^"]*">Nº ${receivableId}</a>`
			)
		);
	}
});

test('a Salida «pagado por» a driver says what they now hold, linked to their envelope', async () => {
	const driver = await fixture.employee({ roles: ['DRIVER'] });
	const paid = {
		direction: 'OUT',
		concept: 'SUPPLIES_EXPENSE',
		description: 'Cinta',
		payee: 'Ferretería',
		payment_method: 'CASH',
		amount: '$10.000',
		movement_date: '2026-10-20',
		paid_by_employee_id: String(driver.employeeId)
	};
	await recordMovement(db, paid, MANAGER);
	const event = eventFor({}, { id: '2' });
	event.url = new URL('http://localhost/caja/2?aviso=registrado');
	state.page.url = event.url;
	const data = await load(event as never);
	const html = withoutComments(render(Page, { props: { data, form: null } as never }).body);
	expect(html).toMatch(
		new RegExp(
			`<a[^>]*href="/efectivo/${driver.employeeId}"[^>]*>[\\s\\S]*tiene[\\s\\S]*por entregar`
		)
	);
	expect(await screenOf(null, MANAGER, '1')).not.toContain('por entregar');
});

test('a PAYROLL movement offers its liquidación to annul instead of «Corregir»', async () => {
	const payroll = {
		concept: 'PAYROLL',
		payment_method: 'TRANSFER',
		amount: -480000,
		movement_date: '2026-10-17',
		entity_type: 'PAYROLL_RUN',
		entity_id: 1,
		attributes: {}
	} as const;
	await db.batch(movementStatements(db, MANAGER, payroll));
	const html = await screenOf(null, MANAGER, '2');
	expect(html).not.toContain('modo=corregir');
	expect(html).not.toContain('Registrar movimiento contrario');
});

test('«Ver origen» carries Caja as volver, and Volver returns to the screen it came from', async () => {
	const orderId = await fixture.order();
	const paymentId = await fixture.payment(orderId);
	state.page.url = new URL(`http://localhost/caja/${paymentId}?mes=2026-10`);
	const event = { ...eventFor({}, { id: String(paymentId) }), url: state.page.url };
	const html = withoutComments(
		render(Page, { props: { data: await load(event as never) } as never }).body
	);
	expect(html).toContain(
		`href="/pedidos/${orderId}?volver=${encodeURIComponent(`/caja/${paymentId}?mes=2026-10`)}"`
	);
	const link = `href="/pedidos/${orderId}?volver=${encodeURIComponent(`/caja/${paymentId}?mes=2026-10`)}"`;
	expect(html.split(link).length - 1).toBeGreaterThanOrEqual(2);
	const back = {
		...event,
		url: new URL(`http://localhost/caja/${paymentId}?volver=%2Fpedidos%2F${orderId}`)
	};
	expect(await load(back as never)).toMatchObject({ volver: `/pedidos/${orderId}` });
	const refused = {
		...event,
		url: new URL(`http://localhost/caja/${paymentId}?volver=%2F%2Fevil.example`)
	};
	expect(await load(refused as never)).toMatchObject({ volver: '/caja' });
});

test("a movimiento contrario's detail is titled with the movement it corrects", async () => {
	await recordOffset(
		db,
		{
			reverses_id: '1',
			description: 'Corrige el comprobante',
			payee: 'Almacén Éxito Laureles',
			payment_method: 'CASH',
			movement_date: '2026-10-21',
			notes: ''
		},
		MANAGER
	);
	const offset = await screenOf(null, MANAGER, '2');
	expect(offset).toContain('Movimiento contrario de #0001');
	expect(await screenOf()).not.toContain('Movimiento contrario de');
});

test('the «…» hints that «Editar» changes the description and a movimiento contrario fixes the value', async () => {
	const hint =
		'Editar cambia la descripción. Para corregir el valor, registra un movimiento contrario.';
	expect(await screenOf()).toContain(hint);
	expect(await screenOf(null, SALES)).not.toContain(hint);
});
