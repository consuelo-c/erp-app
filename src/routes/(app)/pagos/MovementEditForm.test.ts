import { isHttpError, isRedirect } from '@sveltejs/kit';
import { render } from 'svelte/server';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createFixture, DRIVER, MANAGER, SALES, WAREHOUSE } from '#lib/server/db/fixture.ts';
import { useTestEnvironment } from '#lib/server/test-workers.ts';
import { recordCount } from '#lib/server/services/cash-handovers.ts';
import { getMovement, recordMovement, recordOffset } from '#lib/server/services/cash.ts';
import { BANNER_FIRST, CHECK_FIELDS, FORM_IS_NOVALIDATE, withoutComments } from '#lib/test-html.ts';
import { actions, load } from './+page.server';
import Page from './+page.svelte';

let db: D1Database;
let fixture: ReturnType<typeof createFixture>;

beforeEach(async () => {
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime(new Date('2026-11-21T03:00:00Z'));
	fixture = createFixture();
	useTestEnvironment({ DB: fixture.db });
	({ db } = fixture);
	const expense = {
		direction: 'OUT',
		description: 'Compra de jabón y desinfectante',
		payee: 'Almacén Éxito Laureles',
		payment_method: 'CASH',
		amount: '$485',
		movement_date: '2026-11-18'
	};
	await recordMovement(db, expense, MANAGER);
});

afterEach(() => {
	vi.useRealTimers();
});

function eventFor(fields: Record<string, string> = {}, { user = MANAGER, id = '1' } = {}) {
	const url = new URL(`http://localhost/pagos?modo=editar&movimiento=${id}`);
	return {
		locals: { user },
		url,
		request: new Request(url, { method: 'POST', body: new URLSearchParams(fields) })
	};
}

async function formOf(id = '1', form: unknown = null): Promise<string> {
	const data = await load(eventFor({}, { id }) as never);
	return withoutComments(render(Page, { props: { data, form } as never }).body);
}

function inputOf(body: string, id: string): string {
	return new RegExp(`<(input|textarea)[^>]*id="${id}"[^>]*>`).exec(body)?.[0] ?? '';
}

const edit = {
	payment_method: 'CASH',
	amount: '$48.500',
	movement_date: '2026-11-18',
	description: 'Compra de jabón y desinfectante',
	payee: 'Almacén Éxito Laureles',
	reason: 'El valor se digitó sin ceros'
};

test('the edit form opens on the movement as recorded, with «Fecha» never after today and a required «Motivo»', async () => {
	const body = await formOf();
	expect(inputOf(body, 'movement_date')).toContain('value="2026-11-18"');
	expect(inputOf(body, 'movement_date')).toContain('max="2026-11-20"');
	expect(inputOf(body, 'amount')).toContain('value="485"');
	expect(inputOf(body, 'description')).toContain('value="Compra de jabón y desinfectante"');
	expect(inputOf(body, 'payee')).toContain('value="Almacén Éxito Laureles"');
	expect(inputOf(body, 'reason')).toContain('required');
	expect(body).toContain('Pagado a');
	expect(body).toMatch(/<a[^>]*href="\/caja\/1"[^>]*>/);
});

test('saving edits the movement and opens its detail page', async () => {
	const saved = await Promise.resolve()
		.then(() => actions.default(eventFor(edit) as never))
		.catch((thrown: unknown) => thrown);
	expect(isRedirect(saved) && saved.location).toBe('/caja/1?aviso=editado');
	expect(await getMovement(db, 1, MANAGER)).toMatchObject({
		amount: -48500,
		edited: { by: 'manager' },
		notes: [{ text: 'El valor se digitó sin ceros' }]
	});
});

test('a refused edit is a 400 with its message and fields', async () => {
	const refused = await actions.default(eventFor({ ...edit, reason: '' }) as never);
	expect(refused).toMatchObject({ status: 400, data: { errors: { reason: 'Escribe el motivo' } } });
	const body = await formOf('1', (refused as { data: unknown }).data);
	expect(body).toContain('Escribe el motivo');
});

test("a correction's form locks «Fecha», method and amount, saying why", async () => {
	const correction = {
		reverses_id: '1',
		description: 'Corrige el comprobante de egreso # 0001',
		payee: 'Almacén Éxito Laureles',
		payment_method: 'CASH',
		movement_date: '2026-11-19'
	};
	await recordOffset(db, correction, MANAGER);
	const body = await formOf('2');
	for (const id of ['movement_date', 'amount']) {
		expect(inputOf(body, id)).toContain('disabled');
	}
	expect(body).toMatch(/<input[^>]*name="payment_method"[^>]*disabled/);
	expect(inputOf(body, 'description')).not.toContain('disabled');
	expect(body).toContain('Es un movimiento contrario');
});

test('only MANAGER and ADMIN open or post the edit form; a missing movement is a 404', async () => {
	for (const user of [SALES, WAREHOUSE, DRIVER]) {
		for (const call of [load, actions.default]) {
			const thrown = await Promise.resolve()
				.then(() => call(eventFor(edit, { user }) as never))
				.catch((error: unknown) => error);
			expect(isHttpError(thrown, 403)).toBe(true);
		}
	}
	const missing = await Promise.resolve()
		.then(() => load(eventFor({}, { id: '9' }) as never))
		.catch((error: unknown) => error);
	expect(isHttpError(missing, 404)).toBe(true);
	expect((await getMovement(db, 1, MANAGER))?.amount).toBe(-485);
});

test('the edit form is novalidate and a refusal shows its banner first, outlining «Motivo»', async () => {
	const body = await formOf('1', {
		message: CHECK_FIELDS,
		errors: { reason: 'Escribe el motivo', payment_method: 'Escoge el método' }
	});
	expect(body).toMatch(FORM_IS_NOVALIDATE);
	expect(body).toMatch(BANNER_FIRST);
	expect(inputOf(body, 'reason')).toContain('aria-invalid="true"');
	expect(body).toMatch(/<fieldset[^>]*class="choice[^"]*choice--invalid/);
});

test('the edit load brings the holder’s latest cuadre and when the movement was recorded', async () => {
	const driver = await fixture.employee({ roles: ['DRIVER'], full_name: 'Carlos Ospina' });
	const held = {
		direction: 'OUT',
		concept: 'SUPPLIES_EXPENSE',
		description: 'Jabón',
		payee: 'Éxito',
		payment_method: 'CASH',
		amount: '$1.000',
		movement_date: '2026-11-20',
		paid_by_employee_id: String(driver.employeeId)
	};
	await recordMovement(db, held, MANAGER);
	expect(await load(eventFor({}, { id: '2' }) as never)).toMatchObject({
		latestCuadre: null,
		recordedSequence: expect.any(Number)
	});
	await recordCount(db, { employee_id: String(driver.employeeId), counted: '0' }, MANAGER);
	const data = (await load(eventFor({}, { id: '2' }) as never)) as {
		latestCuadre: { sequence: number } | null;
		recordedSequence: number;
	};
	expect(data).toMatchObject({ latestCuadre: { name: 'Carlos Ospina', date: '2026-11-20' } });
	expect(data.recordedSequence).toBeLessThan(data.latestCuadre!.sequence);
});
