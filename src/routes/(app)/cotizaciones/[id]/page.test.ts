import { withoutComments } from '$lib/test-html';
import { render } from 'svelte/server';
import { beforeEach, expect, test, vi } from 'vitest';
import { createFixture, MANAGER, SALES } from '$lib/server/db/fixture';
import { getQuoteDetail } from '$lib/server/services/quotes';
import { actions, load } from './+page.server';
import Page from './+page.svelte';

const state = vi.hoisted(() => ({ page: { url: new URL('http://localhost/cotizaciones/1') } }));
vi.mock('$app/state', () => state);

let db: D1Database;
let fixture: ReturnType<typeof createFixture>;

beforeEach(() => {
	fixture = createFixture();
	({ db } = fixture);
});

async function detailOf(id: number): Promise<string> {
	state.page.url = new URL(`http://localhost/cotizaciones/${id}`);
	const event = {
		locals: { user: SALES },
		params: { id: String(id) },
		platform: { env: { DB: db } }
	};
	const data = await load(event as never);
	return withoutComments(render(Page, { props: { data, form: null } as never }).body);
}

// A dialog's post to the detail's own action, as SALES.
function postToDetail(action: 'agregarNota' | 'cambiarNota', id: number, fields: object) {
	const body = new URLSearchParams(fields as Record<string, string>);
	const event = {
		locals: { user: SALES },
		params: { id: String(id) },
		platform: { env: { DB: db } },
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
