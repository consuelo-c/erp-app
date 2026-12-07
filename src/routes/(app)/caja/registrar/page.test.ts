import { render } from 'svelte/server';
import { withoutComments } from '$lib/test-html';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createFixture, MANAGER } from '$lib/server/db/fixture';
import { recordMovement } from '$lib/server/services/cash';
import { load } from './+page.server';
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
