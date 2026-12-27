import { isHttpError, isRedirect } from '@sveltejs/kit';
import { withoutComments } from '#lib/test-html.ts';
import { render } from 'svelte/server';
import { beforeEach, expect, test } from 'vitest';
import { createFixture, DRIVER, MANAGER, SALES, WAREHOUSE } from '#lib/server/db/fixture.ts';
import { useTestEnvironment } from '#lib/server/test-workers.ts';
import { getProduct } from '#lib/server/services/products.ts';
import { actions, load } from './+page.server';
import Page from './+page.svelte';

let db: D1Database;
let fixture: ReturnType<typeof createFixture>;

beforeEach(() => {
	fixture = createFixture();
	useTestEnvironment({ DB: fixture.db });
	({ db } = fixture);
});

function eventFor(id: number, fields: object = {}, user = MANAGER) {
	const body = new URLSearchParams(fields as Record<string, string>);
	return {
		locals: { user },
		params: { id: String(id) },
		request: new Request('http://localhost', { method: 'POST', body })
	};
}

async function screenOf(id: number, form: unknown = null): Promise<string> {
	const data = await load(eventFor(id) as never);
	return withoutComments(render(Page, { props: { data, form } as never }).body);
}

test("«Notas internas» is the last section, with «Agregar nota» and its author's «Cambiar»", async () => {
	const id = await fixture.product({ name: 'Silla Tiffany' });
	const empty = await screenOf(id);
	expect(empty).toContain('Notas internas (0)');
	expect(empty).toContain('Sin notas. Solo las ve el equipo.');
	expect(empty).toContain('Agregar nota');
	const added = await actions.agregarNota(eventFor(id, { text: 'Lote despicado' }) as never);
	expect(added).toEqual({ noteAdded: true });
	const html = await screenOf(id, added);
	expect(html).toContain('Notas internas (1)');
	expect(html).toContain('value="Silla Tiffany"');
	expect(html).toMatch(/manager · [^<]*·\s*<button[^>]*>\s*Cambiar/);
	expect(html.lastIndexOf('section-title')).toBe(
		html.indexOf('Notas internas') - 'section-title">'.length
	);
});

test('the «⋯» menu opens that product on Conteos with «Nuevo conteo para actualizar»', async () => {
	const id = await fixture.product();
	const html = await screenOf(id);
	expect(html).toMatch(
		new RegExp(`href="/inventario\\?producto=${id}"[^>]*>[\\s\\S]*?Nuevo conteo para actualizar`)
	);
});

test("a blank nota is the dialog's message; a nota is changed by its author", async () => {
	const id = await fixture.product();
	expect(await actions.agregarNota(eventFor(id, { text: ' ' }) as never)).toMatchObject({
		status: 400,
		data: { addNoteMessage: 'Escribe la nota' }
	});
	await actions.agregarNota(eventFor(id, { text: 'Lote' }) as never);
	const [note] = (await getProduct(db, id, MANAGER))?.notes ?? [];
	const changed = { note_id: String(note.id), text: 'Lote despicado' };
	expect(await actions.cambiarNota(eventFor(id, changed) as never)).toEqual({
		noteChanged: true
	});
});

test('saving the form still redirects to Productos', async () => {
	const id = await fixture.product({ name: 'Silla Tiffany' });
	const fields = {
		name: 'Silla Tiffany blanca',
		category: 'CHAIRS_TABLES',
		rental_price: '8.000',
		active: 'on'
	};
	const saved = await Promise.resolve()
		.then(() => actions.guardar(eventFor(id, fields) as never))
		.catch((thrown: unknown) => thrown);
	expect(isRedirect(saved) && saved.location).toBe('/productos?guardado');
});

test("SALES, WAREHOUSE and DRIVER may not read or add a product's notas", async () => {
	const id = await fixture.product();
	for (const user of [SALES, WAREHOUSE, DRIVER]) {
		const added = Promise.resolve().then(() =>
			actions.agregarNota(eventFor(id, { text: 'Nota' }, user) as never)
		);
		expect(isHttpError(await added.catch((thrown: unknown) => thrown), 403)).toBe(true);
		const read = Promise.resolve().then(() => load(eventFor(id, {}, user) as never));
		expect(isHttpError(await read.catch((thrown: unknown) => thrown), 403)).toBe(true);
	}
});
