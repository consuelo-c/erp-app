import { isHttpError, isRedirect } from '@sveltejs/kit';
import { withoutComments } from '#lib/test-html.ts';
import { render } from 'svelte/server';
import { beforeEach, expect, test } from 'vitest';
import { createFixture, DRIVER, MANAGER, SALES, WAREHOUSE } from '#lib/server/db/fixture.ts';
import { useTestEnvironment } from '#lib/server/test-workers.ts';
import { getContact } from '#lib/server/services/contacts.ts';
import { actions, load } from './+page.server';
import Page from './+page.svelte';

let db: D1Database;
let fixture: ReturnType<typeof createFixture>;

beforeEach(() => {
	fixture = createFixture();
	useTestEnvironment({ DB: fixture.db });
	({ db } = fixture);
});

function eventFor(id: number, fields: object = {}, user = SALES) {
	const body = new URLSearchParams(fields as Record<string, string>);
	return {
		locals: { user },
		params: { id: String(id) },
		url: new URL(`http://localhost/contactos/${id}`),
		request: new Request('http://localhost', { method: 'POST', body })
	};
}

async function screenOf(id: number, form: unknown = null): Promise<string> {
	const data = await load(eventFor(id) as never);
	return withoutComments(render(Page, { props: { data, form } as never }).body);
}

test("«Notas internas» is the last section, with «Agregar nota» and its author's «Cambiar»", async () => {
	const id = await fixture.contact({ full_name: 'Luz Marina Restrepo' });
	const empty = await screenOf(id);
	expect(empty).toContain('Notas internas (0)');
	expect(empty).toContain('Sin notas. Solo las ve el equipo.');
	expect(empty).toContain('Agregar nota');
	const added = await actions.agregarNota(eventFor(id, { text: 'Prefiere WhatsApp' }) as never);
	expect(added).toEqual({ noteAdded: true });
	const html = await screenOf(id, added);
	expect(html).toContain('Notas internas (1)');
	expect(html).toContain('value="Luz Marina Restrepo"');
	expect(html).toMatch(/sales · [^<]*·\s*<button[^>]*>\s*Cambiar/);
	expect(html.lastIndexOf('section-title')).toBe(
		html.indexOf('Notas internas') - 'section-title">'.length
	);
});

test("a blank nota is the dialog's message; a nota is changed by its author", async () => {
	const id = await fixture.contact();
	expect(await actions.agregarNota(eventFor(id, { text: ' ' }) as never)).toMatchObject({
		status: 400,
		data: { addNoteMessage: 'Escribe la nota' }
	});
	await actions.agregarNota(eventFor(id, { text: 'Llamar tarde' }) as never);
	const [note] = (await getContact(db, id, MANAGER))?.notes ?? [];
	const changed = { note_id: String(note.id), text: 'Llamar después de las 2' };
	expect(await actions.cambiarNota(eventFor(id, changed) as never)).toEqual({
		noteChanged: true
	});
});

test('saving the form still redirects to Contactos', async () => {
	const id = await fixture.contact({ full_name: 'Luz Marina Restrepo' });
	const fields = { full_name: 'Luz Marina R.', document_id: '1036452118' };
	const saved = await Promise.resolve()
		.then(() => actions.guardar(eventFor(id, fields, MANAGER) as never))
		.catch((thrown: unknown) => thrown);
	expect(isRedirect(saved) && saved.location).toBe('/contactos?guardado');
});

test('blanking a real «Cédula o NIT» is refused on the field, the form kept', async () => {
	const id = await fixture.contact({ full_name: 'Luz Marina Restrepo', document_id: '1036452118' });
	const fields = { full_name: 'Luz Marina R.', document_id: '' };
	const refused = await actions.guardar(eventFor(id, fields, MANAGER) as never);
	expect(refused).toMatchObject({
		status: 400,
		data: { errors: { document_id: 'Escribe la cédula o NIT' } }
	});
	const html = await screenOf(id, (refused as { data: unknown }).data);
	expect(html).toContain('Escribe la cédula o NIT');
	expect(html).toContain('value="Luz Marina R."');
});

test("WAREHOUSE and DRIVER may not read or add a contact's notas", async () => {
	const id = await fixture.contact();
	for (const user of [WAREHOUSE, DRIVER]) {
		const added = Promise.resolve().then(() =>
			actions.agregarNota(eventFor(id, { text: 'Nota' }, user) as never)
		);
		expect(isHttpError(await added.catch((thrown: unknown) => thrown), 403)).toBe(true);
	}
});
