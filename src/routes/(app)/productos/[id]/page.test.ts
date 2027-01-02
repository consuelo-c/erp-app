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

test('WAREHOUSE and DRIVER may not read a product, and nobody but the manager adds a nota', async () => {
	const id = await fixture.product();
	for (const user of [SALES, WAREHOUSE, DRIVER]) {
		const added = Promise.resolve().then(() =>
			actions.agregarNota(eventFor(id, { text: 'Nota' }, user) as never)
		);
		expect(isHttpError(await added.catch((thrown: unknown) => thrown), 403)).toBe(true);
	}
	for (const user of [WAREHOUSE, DRIVER]) {
		const read = Promise.resolve().then(() => load(eventFor(id, {}, user) as never));
		expect(isHttpError(await read.catch((thrown: unknown) => thrown), 403)).toBe(true);
	}
});

test('a Sales rep reads the product as a plain list with its notas, and no form or button', async () => {
	const id = await fixture.product({
		name: 'Silla Tiffany',
		rental_price: '8.000',
		total_quantity: '120',
		replacement_cost: '45.000',
		website_url: 'https://consueloc.com/producto/silla/',
		description: 'Dorada'
	});
	await actions.agregarNota(eventFor(id, { text: 'Lote despicado' }) as never);
	const data = await load(eventFor(id, {}, SALES) as never);
	const html = withoutComments(render(Page, { props: { data, form: null } as never }).body);
	for (const label of [
		'Nombre',
		'Categoría',
		'Variante',
		'Descripción',
		'Página',
		'Precio por día',
		'Cantidad total',
		'Costo de reposición',
		'Estado'
	]) {
		expect(html).toContain(`<span>${label}</span>`);
	}
	expect(html).toContain('Silla Tiffany');
	expect(html).toContain('$8.000');
	expect(html).toContain('$45.000');
	expect(html).toMatch(/<a class="link[^"]*" href="https:\/\/consueloc\.com\/producto\/silla\/"/);
	expect(html).toContain('Activo');
	expect(html).toContain('Lote despicado');
	expect(html).not.toContain('<form');
	expect(html).not.toContain('<button');
	expect(html).not.toContain('Guardar');
	expect(html).not.toContain('Agregar nota');
	expect(html).not.toContain('Cambiar');
});

test('a Sales rep’s save and nota actions are still refused', async () => {
	const id = await fixture.product();
	const calls = [
		() => actions.guardar(eventFor(id, { name: 'Otra' }, SALES) as never),
		() => actions.agregarNota(eventFor(id, { text: 'Nota' }, SALES) as never),
		() => actions.cambiarNota(eventFor(id, { text: 'Nota', note_id: '1' }, SALES) as never)
	];
	for (const call of calls) {
		const refused = await Promise.resolve()
			.then(call)
			.catch((thrown: unknown) => thrown);
		expect(isHttpError(refused, 403)).toBe(true);
	}
});

test('the manager still gets the product form', async () => {
	const id = await fixture.product({ name: 'Silla Tiffany' });
	const html = await screenOf(id);
	expect(html).toContain('value="Silla Tiffany"');
	expect(html).toContain('Guardar cambios');
});
