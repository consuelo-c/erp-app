import { isHttpError } from '@sveltejs/kit';
import { withoutComments } from '$lib/test-html';
import { render } from 'svelte/server';
import { beforeEach, expect, test, vi } from 'vitest';
import { ADMIN, createFixture, MANAGER, SALES, WAREHOUSE, DRIVER } from '$lib/server/db/fixture';
import { editMovement, getMovement, recordMovement } from '$lib/server/services/cash';
import { actions, load } from './+page.server';
import Page from './+page.svelte';

// The book reads the open movement from the URL.
const state = vi.hoisted(() => ({ page: { url: new URL('http://localhost/caja?movimiento=1') } }));
vi.mock('$app/state', () => state);

let db: D1Database;

beforeEach(async () => {
	({ db } = createFixture());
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

function eventFor(fields: object = {}, user = MANAGER) {
	const body = new URLSearchParams(fields as Record<string, string>);
	return {
		cookies,
		locals: { user },
		platform: { env: { DB: db } },
		url: new URL('http://localhost/caja?desde=2026-10-01&hasta=2026-10-31&movimiento=1'),
		request: new Request('http://localhost/caja?/agregarNota', { method: 'POST', body })
	};
}

async function screenOf(form: unknown = null): Promise<string> {
	const data = await load(eventFor() as never);
	return withoutComments(render(Page, { props: { data, form } as never }).body);
}

test("the movement's detail has «Agregar nota» in its «…» and «Notas internas» after the detail list", async () => {
	const empty = await screenOf();
	expect(empty).toContain('Notas internas (0)');
	// Both the phone's view and the desktop's panel: each its own menu and its own thread.
	expect(empty.match(/Agregar nota/g)?.length).toBeGreaterThanOrEqual(4);
	const added = await actions.agregarNota(eventFor({ id: '1', text: 'Con IVA' }) as never);
	expect(added).toEqual({ noteAdded: true });
	const html = await screenOf(added);
	expect(html).toContain('Notas internas (1)');
	expect(html).toMatch(/Con IVA[\s\S]*manager · [^<]*·\s*<button[^>]*>\s*Cambiar/);
	const list = html.indexOf('class="detail-list"');
	expect(list).toBeGreaterThan(-1);
	expect(html.indexOf('Notas internas', list)).toBeGreaterThan(list);
	// Each thread's dialogs post their own form.
	const formIds = [...html.matchAll(/<form id="([^"]+)"/g)].map(([, id]) => id);
	expect(new Set(formIds).size).toBe(formIds.length);
});

test("a blank nota is the dialog's message; a nota is changed by its author", async () => {
	expect(await actions.agregarNota(eventFor({ id: '1', text: ' ' }) as never)).toMatchObject({
		status: 400,
		data: { addNoteMessage: 'Escribe la nota' }
	});
	expect(await actions.agregarNota(eventFor({ id: '9', text: 'Nota' }) as never)).toMatchObject({
		status: 400,
		data: { addNoteMessage: 'Ese movimiento no existe' }
	});
	await actions.agregarNota(eventFor({ id: '1', text: 'Con IVA' }) as never);
	const [note] = (await getMovement(db, 1, MANAGER))?.notes ?? [];
	const changed = { note_id: String(note.id), text: 'Con IVA del 19%' };
	expect(await actions.cambiarNota(eventFor(changed) as never)).toEqual({ noteChanged: true });
	expect((await getMovement(db, 1, MANAGER))?.notes[0].text).toBe('Con IVA del 19%');
});

test("only MANAGER and ADMIN add a movement's notas", async () => {
	for (const user of [SALES, WAREHOUSE, DRIVER]) {
		const added = Promise.resolve().then(() =>
			actions.agregarNota(eventFor({ id: '1', text: 'Nota' }, user) as never)
		);
		expect(isHttpError(await added.catch((thrown: unknown) => thrown), 403)).toBe(true);
	}
	expect((await getMovement(db, 1, MANAGER))?.notes).toEqual([]);
});

test('the text search reads «Nombre o descripción»', async () => {
	expect(await screenOf()).toContain('placeholder="Nombre o descripción"');
});

test("the movement's «…» offers «Editar»; once edited, its detail says who edited it and when", async () => {
	const before = await screenOf();
	expect(before.match(/href="\/caja\/editar\?movimiento=1"/g)?.length).toBe(2);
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
