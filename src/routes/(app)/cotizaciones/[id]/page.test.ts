import { withoutComments } from '#lib/test-html.ts';
import { render } from 'svelte/server';
import { beforeEach, expect, test, vi } from 'vitest';
import { createFixture, MANAGER, SALES } from '#lib/server/db/fixture.ts';
import { useTestEnvironment } from '#lib/server/test-workers.ts';
import { cancelQuote, getQuoteDetail } from '#lib/server/services/quotes.ts';
import { actions, load } from './+page.server';
import Page from './+page.svelte';

const state = vi.hoisted(() => ({ page: { url: new URL('http://localhost/cotizaciones/1') } }));
vi.mock('$app/state', () => state);

let db: D1Database;
let fixture: ReturnType<typeof createFixture>;

beforeEach(() => {
	fixture = createFixture();
	useTestEnvironment({ DB: fixture.db });
	({ db } = fixture);
});

async function detailOf(id: number, search = ''): Promise<string> {
	state.page.url = new URL(`http://localhost/cotizaciones/${id}${search}`);
	const event = {
		locals: { user: SALES },
		params: { id: String(id) },
		url: state.page.url
	};
	const data = await load(event as never);
	return withoutComments(render(Page, { props: { data, form: null } as never }).body);
}

function postToDetail(action: 'agregarNota' | 'cambiarNota', id: number, fields: object) {
	const body = new URLSearchParams(fields as Record<string, string>);
	const event = {
		locals: { user: SALES },
		params: { id: String(id) },
		request: new Request('http://localhost', { method: 'POST', body })
	};
	return actions[action](event as never);
}

test("«Notas internas» is the last section, with «Agregar nota» and its author's «Cambiar»", async () => {
	const id = await fixture.quote();
	const empty = await detailOf(id);
	expect(empty).toContain('Notas internas (0)');
	expect(empty).toContain('Sin notas. Solo las ve el equipo.');
	expect(empty).toContain('Agregar nota');
	expect(await postToDetail('agregarNota', id, { text: 'Pidió precio especial' })).toEqual({
		noteAdded: true
	});
	const html = await detailOf(id);
	expect(html).toContain('Notas internas (1)');
	expect(html).toMatch(/sales · [^<]*·\s*<button[^>]*>\s*Cambiar/);
	expect(html.lastIndexOf('section-title')).toBe(
		html.indexOf('Notas internas') - 'section-title">'.length
	);
});

test("a blank nota is the dialog's message; a nota is changed by its author", async () => {
	const id = await fixture.quote();
	expect(await postToDetail('agregarNota', id, { text: ' ' })).toMatchObject({
		status: 400,
		data: { addNoteMessage: 'Escribe la nota' }
	});
	await postToDetail('agregarNota', id, { text: 'Llamar el lunes' });
	const [note] = (await getQuoteDetail(db, id, MANAGER))?.notes ?? [];
	expect(
		await postToDetail('cambiarNota', id, { note_id: String(note.id), text: 'Llamar el martes' })
	).toEqual({ noteChanged: true });
	expect((await getQuoteDetail(db, id, SALES))?.notes).toMatchObject([
		{ text: 'Llamar el martes' }
	]);
});

test('the observaciones show after «Evento», in their box, apart from the notas', async () => {
	const id = await fixture.quote({ observations: 'Incluye montaje', event_date: '2026-12-12' });
	const html = await detailOf(id);
	const box = html.indexOf('Observaciones para el cliente');
	expect(box).toBeGreaterThan(html.indexOf('Evento'));
	expect(html.slice(box)).toMatch(
		/Incluye montaje[^]*Las ve el cliente en su enlace y en la impresión[^]*Notas internas/
	);
	expect(await detailOf(await fixture.quote())).not.toContain('Observaciones para el cliente');
});

test('«Productos» lists the lines by name, each «Nombre × cantidad» with the prices not bold', async () => {
	const sillas = await fixture.product({ name: 'Sillas Adultos', rental_price: '2500' });
	const mantel = await fixture.product({ name: 'mantel blanco', rental_price: '8000' });
	const arbol = await fixture.product({ name: 'Árbol de luces', rental_price: '30000' });
	const lines = [
		{ product_id: sillas, qty: 24, unit_price: 2500 },
		{ product_id: mantel, qty: 4, unit_price: 8000 },
		{ product_id: arbol, qty: 1, unit_price: 25000 }
	];
	const body = await detailOf(await fixture.quote({ quote_items: lines }));
	const shown = body.matchAll(
		/<li class="detail-list__row--plain"><span>\s*([^<]+?) <b>× (\d+)<\/b>/g
	);
	expect([...shown].map(([, name, qty]) => `${name} × ${qty}`)).toEqual([
		'Árbol de luces × 1',
		'mantel blanco × 4',
		'Sillas Adultos × 24'
	]);
	expect(body).toMatch(
		/Árbol de luces <b>× 1<\/b>\s*<span class="meta[^"]*">Lista \$30\.000 · Cobrado \$25\.000<\/span>/
	);
});

test('a Vigente quote ends with a primary «Convertir en pedido», out of the «…»', async () => {
	const id = await fixture.quote();
	const html = await detailOf(id);
	const menu = /<ul class="action-menu__list[^"]*"[\s\S]*?<\/ul>/.exec(html)?.[0] ?? '';
	expect(menu).not.toContain('Convertir en pedido');
	expect(html).toMatch(
		new RegExp(
			`Siguiente paso[\\s\\S]*?<a[^>]*href="/pedidos/nuevo\\?cotizacion=${id}"[^>]*>[\\s\\S]*?Convertir en pedido`
		)
	);
});

test('a Convertida or Cancelada quote has no button, and the Convertida one links its pedido', async () => {
	const order = await fixture.order();
	const converted = await detailOf(1);
	expect(converted).not.toContain('Siguiente paso');
	expect(converted).toMatch(new RegExp(`Convertida en el pedido\\s*<a href="/pedidos/${order}`));
	const id = await fixture.quote();
	await cancelQuote(db, { id }, SALES);
	expect(await detailOf(id)).not.toContain('Siguiente paso');
});

test('a Vencida quote has no button', async () => {
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime(new Date('2026-12-10T15:00:00Z'));
	const id = await fixture.quote({ valid_until: '2026-12-14' });
	vi.setSystemTime(new Date('2026-12-20T15:00:00Z'));
	const html = await detailOf(id);
	vi.useRealTimers();
	expect(html).not.toContain('Siguiente paso');
});

test('the title is «Cotización #N» and the client’s name a heading, not the picker’s box', async () => {
	const id = await fixture.quote();
	const html = await detailOf(id);
	expect(html).toMatch(new RegExp(`<h1[^>]*>\\s*Cotización #${id}\\s*</h1>`));
	expect(html).toMatch(/<h2 class="section-title client-name[^"]*">/);
});

test('a converted cotización greys «Editar» with its reason', async () => {
	await fixture.order();
	const html = await detailOf(1);
	const menu = /<ul class="action-menu__list[^"]*"[\s\S]*?<\/ul>/.exec(html)?.[0] ?? '';
	const reasonOf = (label: string) =>
		new RegExp(
			`<button[^>]*disabled[^>]*>[\\s\\S]*?${label}[\\s\\S]*?<small[^>]*>([^<]*)</small>`
		).exec(menu)?.[1];
	expect(reasonOf('Editar')).toBe('Esta cotización ya se convirtió en pedido: no se puede editar.');
	expect(menu).toMatch(/<a[^>]*href="\/cotizaciones\/1\/impresion"/);
});

test('the menu lists Imprimir, Historial, the links, then the work, with «Cotizar de nuevo» for «Duplicar»', async () => {
	const html = await detailOf(await fixture.quote());
	const menu = /<ul class="action-menu__list[^"]*"[\s\S]*?<\/ul>/.exec(html)?.[0] ?? '';
	const labels = ['Imprimir', 'Historial', 'Editar', 'Cotizar de nuevo', 'Agregar nota'];
	const at = labels.map((label) => menu.indexOf(label));
	expect(at.every((position) => 0 <= position)).toBe(true);
	expect(at).toEqual([...at].sort((first, second) => first - second));
	expect(menu).not.toContain('Duplicar');
	expect(menu).toMatch(/printer[\s\S]*?Imprimir/);
	expect(menu).toMatch(/repeat[\s\S]*?Cotizar de nuevo/);
});

test('after a save, «Cotización guardada con éxito» carries a link to convert the quote', async () => {
	const id = await fixture.quote();
	const html = await detailOf(id, '?guardado');
	expect(html).toMatch(
		new RegExp(
			`Cotización guardada con éxito\\.\\s*<a href="/pedidos/nuevo\\?cotizacion=${id}">Convertir en pedido</a>`
		)
	);
	expect(await detailOf(id)).not.toContain('Cotización guardada');
});

test('a Vencida quote gets the plain notice, with no link in it', async () => {
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime(new Date('2026-12-10T15:00:00Z'));
	const id = await fixture.quote({ valid_until: '2026-12-14' });
	vi.setSystemTime(new Date('2026-12-20T15:00:00Z'));
	const html = await detailOf(id, '?guardado');
	vi.useRealTimers();
	expect(html).toContain('Cotización guardada con éxito');
	expect(html).not.toMatch(/Cotización guardada con éxito\.\s*<a/);
});

test('«Cancelar cotización» is in the menu of a Vigente quote only, with its confirmation', async () => {
	const html = await detailOf(await fixture.quote());
	const menu = /<ul class="action-menu__list[^"]*"[\s\S]*?<\/ul>/.exec(html)?.[0] ?? '';
	expect(menu).toContain('Cancelar cotización');
	expect(html).toContain('La cotización queda cancelada y no se puede reactivar.');
	expect(html).toContain('Para retomarla, «Cotizar de nuevo».');
	expect(html).not.toContain('Motivo');
});

test('a cancelled quote reads Cancelada, offers no edit, convert or cancel, and keeps the rest', async () => {
	const id = await fixture.quote();
	expect(await cancelFrom(id)).toEqual({ cancelled: true });
	const html = await detailOf(id);
	const menu = /<ul class="action-menu__list[^"]*"[\s\S]*?<\/ul>/.exec(html)?.[0] ?? '';
	expect(html).toContain('Cancelada');
	expect(menu).not.toContain('Cancelar cotización');
	for (const label of ['Imprimir', 'Historial', 'Cotizar de nuevo', 'Agregar nota']) {
		expect(menu).toContain(label);
	}
	expect(menu).toContain('Copiar enlace del cliente');
	expect(menu).toMatch(
		/<button[^>]*disabled[^>]*>[\s\S]*?Editar[\s\S]*?<small[^>]*>Esta cotización está cancelada: no se puede editar\./
	);
});

test('cancelling twice is the second refusal, as a message', async () => {
	const id = await fixture.quote();
	await cancelQuote(db, { id }, SALES);
	expect(await cancelFrom(id)).toMatchObject({
		status: 400,
		data: { cancelMessage: `La cotización #${id} ya está cancelada.` }
	});
});

function cancelFrom(id: number) {
	const event = {
		locals: { user: SALES },
		params: { id: String(id) }
	};
	return actions.cancelar(event as never);
}
