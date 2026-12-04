import { isHttpError } from '@sveltejs/kit';
import { withoutComments } from '$lib/test-html';
import { render } from 'svelte/server';
import { beforeEach, expect, test } from 'vitest';
import { createFixture, DRIVER, MANAGER, SALES, WAREHOUSE } from '$lib/server/db/fixture';
import { getEmployee } from '$lib/server/services/employees';
import { actions, load } from './+page.server';
import Page from './+page.svelte';

let db: D1Database;
let fixture: ReturnType<typeof createFixture>;

beforeEach(() => {
	fixture = createFixture();
	({ db } = fixture);
});

function eventFor(id: number, fields: object = {}, user = MANAGER) {
	const body = new URLSearchParams(fields as Record<string, string>);
	return {
		locals: { user },
		params: { id: String(id) },
		platform: { env: { DB: db } },
		request: new Request('http://localhost', { method: 'POST', body })
	};
}

async function screenOf(id: number, form: unknown = null): Promise<string> {
	const data = await load(eventFor(id) as never);
	return withoutComments(render(Page, { props: { data, form } as never }).body);
}

async function hired(): Promise<number> {
	const { employeeId } = await fixture.employee({
		roles: ['WAREHOUSE'],
		full_name: 'Carlos Vélez'
	});
	return Number(employeeId);
}

test("«Notas internas» is the last section, with «Agregar nota» and its author's «Cambiar»", async () => {
	const id = await hired();
	const empty = await screenOf(id);
	expect(empty).toContain('Notas internas (0)');
	expect(empty).toContain('Sin notas. Solo las ve el equipo.');
	expect(empty).toContain('Agregar nota');
	const added = await actions.agregarNota(
		eventFor(id, { text: 'Pide permiso los viernes' }) as never
	);
	expect(added).toEqual({ noteAdded: true });
	// The dialog's answer reaches the screen as its `form`: the employee's form keeps its fields.
	const html = await screenOf(id, added);
	expect(html).toContain('Notas internas (1)');
	expect(html).toContain('value="Carlos Vélez"');
	expect(html).not.toContain('Datos guardados');
	expect(html).toMatch(/manager · [^<]*·\s*<button[^>]*>\s*Cambiar/);
	expect(html.lastIndexOf('section-title')).toBe(
		html.indexOf('Notas internas') - 'section-title">'.length
	);
});

test("a blank nota is the dialog's message; a nota is changed by its author", async () => {
	const id = await hired();
	expect(await actions.agregarNota(eventFor(id, { text: ' ' }) as never)).toMatchObject({
		status: 400,
		data: { addNoteMessage: 'Escribe la nota' }
	});
	await actions.agregarNota(eventFor(id, { text: 'Pide permiso' }) as never);
	const [note] = (await getEmployee(db, id, MANAGER))?.notes ?? [];
	const changed = { note_id: String(note.id), text: 'Pide permiso los viernes' };
	expect(await actions.cambiarNota(eventFor(id, changed) as never)).toEqual({
		noteChanged: true
	});
	expect((await getEmployee(db, id, MANAGER))?.notes[0].text).toBe('Pide permiso los viernes');
});

test("SALES, WAREHOUSE and DRIVER may not read or add an employee's notas", async () => {
	const id = await hired();
	for (const user of [SALES, WAREHOUSE, DRIVER]) {
		const added = Promise.resolve().then(() =>
			actions.agregarNota(eventFor(id, { text: 'Nota' }, user) as never)
		);
		expect(isHttpError(await added.catch((thrown: unknown) => thrown), 403)).toBe(true);
		const read = Promise.resolve().then(() => load(eventFor(id, {}, user) as never));
		expect(isHttpError(await read.catch((thrown: unknown) => thrown), 403)).toBe(true);
	}
});
