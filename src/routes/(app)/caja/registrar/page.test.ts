import { isRedirect } from '@sveltejs/kit';
import { render } from 'svelte/server';
import { withoutComments } from '$lib/test-html';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createFixture, MANAGER } from '$lib/server/db/fixture';
import { getMovement, recordMovement } from '$lib/server/services/cash';
import { actions, load } from './+page.server';
import Page from './+page.svelte';

let db: D1Database;

beforeEach(() => {
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime(new Date('2026-11-21T03:00:00Z')); // 10 p.m. on 20 November in Bogotá
	({ db } = createFixture());
});

afterEach(() => {
	vi.useRealTimers();
});

async function tabOf(search = ''): Promise<string> {
	const event = {
		locals: { user: MANAGER },
		platform: { env: { DB: db } },
		url: new URL(`http://localhost/caja/registrar${search}`)
	};
	const data = await load(event as never);
	return withoutComments(render(Page, { props: { data, form: null } as never }).body);
}

// «Fecha» as rendered: empty, date only, and never after today in Bogotá.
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
		platform: { env: { DB: db } },
		url: new URL('http://localhost/caja/registrar'),
		request: new Request('http://localhost/caja/registrar', {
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
	expectEmptyFecha(await tabOf('?corrige=1'));
});
