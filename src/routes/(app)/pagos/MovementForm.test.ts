import { isHttpError, isRedirect } from '@sveltejs/kit';
import { render } from 'svelte/server';
import { withoutComments } from '#lib/test-html.ts';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createFixture, DRIVER, MANAGER, SALES, WAREHOUSE } from '#lib/server/db/fixture.ts';
import { useTestEnvironment } from '#lib/server/test-workers.ts';
import { getMovement, recordMovement, recordOffset } from '#lib/server/services/cash.ts';
import { actions, load } from './+page.server';
import Page from './+page.svelte';

let db: D1Database;

beforeEach(() => {
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime(new Date('2026-11-21T03:00:00Z'));
	({ db } = createFixture());
	useTestEnvironment({ DB: db });
});

afterEach(() => {
	vi.useRealTimers();
});

async function tabOf(search = ''): Promise<string> {
	const event = {
		locals: { user: MANAGER },
		url: new URL(`http://localhost/pagos${search}`)
	};
	const data = await load(event as never);
	return withoutComments(render(Page, { props: { data, form: null } as never }).body);
}

function fechaOf(body: string): string {
	return /<input[^>]*id="movement_date"[^>]*>/.exec(body)?.[0] ?? '';
}

function expectEmptyFecha(body: string): void {
	const fecha = fechaOf(body);
	expect(fecha).toContain('type="date"');
	expect(fecha).toContain('required');
	expect(fecha).toContain('max="2026-11-20"');
	expect(fecha).not.toMatch(/value="[^"]/);
}

test('«Registrar» starts «Fecha» empty, a required date no later than today in Bogotá', async () => {
	expectEmptyFecha(await tabOf());
});

test('«Registrar» takes no nota: a movement gets its notas from its detail page', async () => {
	expect(await tabOf()).not.toMatch(/name="notes"|Nota \(opcional\)/);
});

test('a recorded movement opens its detail page, saying it was recorded', async () => {
	const typed = {
		direction: 'OUT',
		description: 'Compra de jabón y desinfectante',
		payee: 'Almacén Éxito Laureles',
		payment_method: 'CASH',
		amount: '$48.500',
		movement_date: '2026-11-18'
	};
	const event = {
		locals: { user: MANAGER },
		url: new URL('http://localhost/pagos'),
		request: new Request('http://localhost/pagos', {
			method: 'POST',
			body: new URLSearchParams(typed)
		})
	};
	const saved = await Promise.resolve()
		.then(() => actions.default(event as never))
		.catch((thrown: unknown) => thrown);
	expect(isRedirect(saved) && saved.location).toBe('/caja/1?aviso=registrado');
	expect(await getMovement(db, 1, MANAGER)).toMatchObject({ amount: -48500 });
});

test("an offset starts «Fecha» empty too, not on its original's date", async () => {
	const expense = {
		direction: 'OUT',
		description: 'Compra de jabón y desinfectante',
		payee: 'Almacén Éxito Laureles',
		payment_method: 'CASH',
		amount: '$48.500',
		movement_date: '2026-11-18'
	};
	await recordMovement(db, expense, MANAGER);
	expectEmptyFecha(await tabOf('?movimiento=1&modo=corregir'));
});

const expense = {
	direction: 'OUT',
	description: 'Compra de jabón',
	payee: 'Almacén Éxito',
	payment_method: 'CASH',
	amount: '$48.500',
	movement_date: '2026-11-18'
};

function postOf(search: string, fields: Record<string, string>, user = MANAGER) {
	const url = new URL(`http://localhost/pagos${search}`);
	return {
		locals: { user },
		url,
		request: new Request(url, { method: 'POST', body: new URLSearchParams(fields) })
	};
}

async function outcomeOf(event: unknown): Promise<unknown> {
	return Promise.resolve()
		.then(() => actions.default(event as never))
		.catch((thrown: unknown) => thrown);
}

test('only MANAGER and ADMIN open or post a free movement', async () => {
	for (const user of [SALES, WAREHOUSE, DRIVER]) {
		for (const call of [load, actions.default]) {
			const thrown = await Promise.resolve()
				.then(() => call(postOf('', expense, user) as never))
				.catch((error: unknown) => error);
			expect(isHttpError(thrown, 403)).toBe(true);
		}
	}
	expect(await getMovement(db, 1, MANAGER)).toBeNull();
});

test('«Corregir» shows the original, locks amount and type, and lands on the contrario', async () => {
	await recordMovement(db, expense, MANAGER);
	const body = await tabOf('?movimiento=1&modo=corregir');
	expect(body).toContain('Corrige el comprobante de egreso');
	expect(/<input[^>]*id="amount"[^>]*>/.exec(body)?.[0]).toContain('readonly');
	expect(body).toMatch(/<input[^>]*name="direction"[^>]*value="OUT"[^>]*disabled/);
	const saved = await outcomeOf(
		postOf('?movimiento=1&modo=corregir', {
			direction: 'IN',
			description: 'Corrige',
			payee: 'Almacén Éxito',
			payment_method: 'CASH',
			movement_date: '2026-11-19'
		})
	);
	expect(isRedirect(saved) && saved.location).toBe('/caja/2?aviso=registrado');
	expect(await getMovement(db, 2, MANAGER)).toMatchObject({ amount: 48500 });
});

test('«Corregir» is refused on a contrario and on an already-corrected movement', async () => {
	await recordMovement(db, expense, MANAGER);
	await recordOffset(
		db,
		{ ...expense, direction: 'IN', reverses_id: '1', movement_date: '2026-11-19' },
		MANAGER
	);
	for (const id of ['1', '2']) {
		const thrown = await Promise.resolve()
			.then(() => load(postOf(`?movimiento=${id}&modo=corregir`, {}) as never))
			.catch((error: unknown) => error);
		expect(isHttpError(thrown, 400)).toBe(true);
		const refused = await outcomeOf(
			postOf(`?movimiento=${id}&modo=corregir`, { ...expense, direction: 'IN', reverses_id: id })
		);
		expect(refused).toMatchObject({ status: 400 });
	}
});

test('a movement without a modo, or a missing one, is a 404', async () => {
	for (const search of [
		'?movimiento=1',
		'?movimiento=1&modo=otro',
		'?movimiento=9&modo=corregir'
	]) {
		const thrown = await Promise.resolve()
			.then(() => load(postOf(search, {}) as never))
			.catch((error: unknown) => error);
		expect(isHttpError(thrown, 404)).toBe(true);
	}
});

test('«Registrar» is titled «Registrar movimiento» and opens with no direction picked', async () => {
	const body = await tabOf();
	expect(body).toMatch(/<h1[^>]*>Registrar movimiento<\/h1>/);
	const directions = [...body.matchAll(/<input[^>]*name="direction"[^>]*>/g)].map(([tag]) => tag);
	expect(directions).toHaveLength(2);
	for (const tag of directions) {
		expect(tag).not.toContain('checked');
	}
});

test('posting without a direction is refused on that field and writes nothing', async () => {
	const withoutDirection: Record<string, string> = { ...expense };
	delete withoutDirection.direction;
	const refused = await outcomeOf(postOf('', withoutDirection));
	expect(refused).toMatchObject({
		status: 400,
		data: { errors: { direction: 'Escoge si es una entrada o una salida' } }
	});
	expect(await getMovement(db, 1, MANAGER)).toBeNull();
});

test('before a direction is picked, the Salida-only fields stay hidden', async () => {
	const body = await tabOf();
	expect(body).not.toContain('name="concept"');
	expect(body).not.toContain('name="paid_by_employee_id"');
	expect(body).not.toContain('Cuenta de destino');
});
