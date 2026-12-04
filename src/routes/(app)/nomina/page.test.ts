import { isHttpError } from '@sveltejs/kit';
import { withoutComments } from '$lib/test-html';
import { render } from 'svelte/server';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createFixture, DRIVER, MANAGER, SALES, WAREHOUSE } from '$lib/server/db/fixture';
import { openWeek, type Draft } from '$lib/server/services/payroll';
import { actions, load } from './+page.server';
import Page from './+page.svelte';

// Saturday the 17th: the week settled is Monday 12 to Saturday 17.
const WEEK = '2026-10-12';

let db: D1Database;
let employeeId: number;

beforeEach(async () => {
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime(new Date('2026-10-17T17:00:00Z')); // noon in Bogotá
	const fixture = createFixture();
	({ db } = fixture);
	const ana = await fixture.employee({
		roles: ['WAREHOUSE'],
		full_name: 'Ana Pérez',
		start: '2026-07-01'
	});
	employeeId = Number(ana.employeeId);
});

afterEach(() => {
	vi.useRealTimers();
});

const cookies = { get: () => undefined, set: () => {}, delete: () => {} };

function eventFor(fields: object = {}, user = MANAGER) {
	const body = new URLSearchParams(fields as Record<string, string>);
	const query = new URLSearchParams({ empleado: String(employeeId), semana: WEEK });
	return {
		cookies,
		locals: { user },
		platform: { env: { DB: db } },
		url: new URL(`http://localhost/nomina?${query}`),
		request: new Request('http://localhost/nomina', { method: 'POST', body })
	};
}

async function screenOf(form: unknown = null): Promise<string> {
	const data = await load(eventFor() as never);
	return withoutComments(render(Page, { props: { data, form } as never }).body);
}

async function draft(): Promise<Draft> {
	const week = await openWeek(db, { employeeId, week: WEEK }, MANAGER);
	return week!.draft!;
}

// The settlement's form as the screen posts it, untouched.
async function settlementForm(): Promise<Record<string, string>> {
	const saved = await draft();
	const values: Record<string, string> = {
		employee_id: String(employeeId),
		period_start: WEEK,
		week_number: String(saved.weekNumber),
		payment_date: saved.paymentDate,
		payment_method: 'CASH',
		LOANS: '0',
		OTHER: '0'
	};
	for (const line of saved.earnings) {
		values[line.concept] = String(null === line.qty ? line.amount : line.qty);
	}
	return values;
}

test('«Notas internas» and «Agregar nota» show only once the week has its payroll run', async () => {
	const unsaved = await screenOf();
	expect(unsaved).not.toContain('Notas internas');
	expect(unsaved).not.toContain('Agregar nota');
	expect(await actions.guardar(eventFor(await settlementForm()) as never)).toEqual({ saved: true });
	const saved = await screenOf();
	expect(saved).toContain('Notas internas (0)');
	expect(saved).toContain('Agregar nota');
	expect(saved).toContain(`name="id" value="${(await draft()).runId}"`);
});

test('a paid payroll takes notas, and its author may change one', async () => {
	expect(await actions.pagar(eventFor(await settlementForm()) as never)).toEqual({ paid: true });
	const { runId } = await draft();
	const added = await actions.agregarNota(
		eventFor({ id: String(runId), text: 'Se le prestaron $50.000' }) as never
	);
	expect(added).toEqual({ noteAdded: true });
	const html = await screenOf(added);
	expect(html).toContain('Notas internas (1)');
	expect(html).toMatch(
		/Se le prestaron \$50\.000[\s\S]*manager · [^<]*·\s*<button[^>]*>\s*Cambiar/
	);
	const [note] = (await draft()).notes;
	const changed = { note_id: String(note.id), text: 'Se le prestaron $60.000' };
	expect(await actions.cambiarNota(eventFor(changed) as never)).toEqual({ noteChanged: true });
	expect((await draft()).notes[0].text).toBe('Se le prestaron $60.000');
	expect(
		await actions.agregarNota(eventFor({ id: String(runId), text: ' ' }) as never)
	).toMatchObject({ status: 400, data: { addNoteMessage: 'Escribe la nota' } });
});

test("only ADMIN and MANAGER add a payroll's notas", async () => {
	await actions.guardar(eventFor(await settlementForm()) as never);
	const { runId } = await draft();
	for (const user of [SALES, WAREHOUSE, DRIVER]) {
		const added = Promise.resolve().then(() =>
			actions.agregarNota(eventFor({ id: String(runId), text: 'Nota' }, user) as never)
		);
		expect(isHttpError(await added.catch((thrown: unknown) => thrown), 403)).toBe(true);
	}
	expect((await draft()).notes).toEqual([]);
});
