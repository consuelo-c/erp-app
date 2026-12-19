import { render } from 'svelte/server';
import { beforeEach, expect, test, vi } from 'vitest';
import { createFixture, MANAGER, WAREHOUSE } from '#lib/server/db/fixture.ts';
import { useTestEnvironment } from '#lib/server/test-workers.ts';
import { approveCount, submitCount } from '#lib/server/services/inventory.ts';
import { BANNER_FIRST, CHECK_FIELDS, withoutComments } from '#lib/test-html.ts';
import { load as loadNew } from './nuevo/+page.server';
import NewPage from './nuevo/+page.svelte';
import { load as loadCount } from './[id]/+page.server';
import CountPage from './[id]/+page.svelte';

const state = vi.hoisted(() => ({ page: { url: new URL('http://localhost/inventario') } }));
vi.mock('$app/state', () => state);

let db: D1Database;
let chair: number;
let countId: number;

beforeEach(async () => {
	const fixture = createFixture();
	useTestEnvironment({ DB: fixture.db });
	({ db } = fixture);
	chair = await fixture.product({
		name: 'Silla Tiffany dorada',
		rental_price: '1.000',
		total_quantity: '800'
	});
	const sent = await submitCount(
		db,
		{ items: [{ product_id: chair, counted_qty: 790 }] },
		WAREHOUSE
	);
	countId = sent.ok ? sent.id : 0;
});

function eventFor(user = MANAGER) {
	return {
		locals: { user },
		params: { id: String(countId) }
	} as never;
}

async function newCountBody(form: unknown): Promise<string> {
	const data = await loadNew(eventFor());
	return withoutComments(render(NewPage, { props: { data, form } as never }).body);
}

async function countBody(form: unknown): Promise<string> {
	const data = await loadCount(eventFor());
	return withoutComments(render(CountPage, { props: { data, form } as never }).body);
}

function formOf(body: string, id: string): string {
	return new RegExp(`<form[^>]*id="${id}"[^>]*>[\\s\\S]*?</form>`).exec(body)?.[0] ?? '';
}

test('the new count form is novalidate and a whole-count refusal is the banner alone', async () => {
	const body = await newCountBody({
		message: CHECK_FIELDS,
		errors: { items: 'Escribe la cantidad de al menos un producto' }
	});
	expect(body).toMatch(/<form[^>]*id="count"[^>]*\snovalidate/);
	expect(formOf(body, 'count')).toMatch(BANNER_FIRST);
	expect(body).toContain('Escribe la cantidad de al menos un producto</div>');
});

test('the review forms are novalidate, each with its banner first', async () => {
	const pending = await countBody({
		approveMessage: 'El conteo ya se aprobó',
		rejectMessage: 'Ya no está pendiente'
	});
	for (const id of ['approve', 'reject']) {
		expect(formOf(pending, id)).toMatch(/\snovalidate/);
	}
	expect(formOf(pending, 'approve')).toMatch(BANNER_FIRST);
	expect(formOf(pending, 'reject')).toMatch(BANNER_FIRST);
	expect(formOf(pending, 'reject')).toContain('Ya no está pendiente');
});

test('the reverse form outlines «Motivo» under its banner', async () => {
	await approveCount(db, { id: countId, edits: [] }, MANAGER);
	const body = await countBody({ reverseMessage: 'Escribe el motivo' });
	expect(formOf(body, 'reverse')).toMatch(/\snovalidate/);
	expect(formOf(body, 'reverse')).toMatch(BANNER_FIRST);
	expect(body).toMatch(/<textarea[^>]*id="reverse-reason"[^>]*aria-invalid="true"/);
	expect(body).toContain('Escribe el motivo</p>');
});
