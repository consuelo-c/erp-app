import { render } from 'svelte/server';
import { beforeEach, expect, test } from 'vitest';
import { ADMIN, createFixture } from '#lib/server/db/fixture.ts';
import { getSignature, getSystemSettings } from '#lib/server/services/settings.ts';
import { useTestEnvironment } from '#lib/server/test-workers.ts';
import { actions, load } from './+page.server';
import Page from './+page.svelte';

let db: D1Database;

beforeEach(() => {
	({ db } = createFixture());
	useTestEnvironment({ DB: db });
});

const event = (request?: Request) => ({ locals: { user: ADMIN }, request }) as never;

async function post(fields: Record<string, string | File> = {}, overrides = {}) {
	const settings = await getSystemSettings(db, ['COMPANY', 'QUOTES', 'RECEIVABLES'], ADMIN);
	const body = new FormData();
	for (const [name, value] of Object.entries({ ...settings, ...overrides, ...fields })) {
		body.set(name, value as string | File);
	}
	return new Request('http://localhost/configuracion', { method: 'POST', body });
}

const png = new File([Buffer.from('png bytes')], 'firma.png', { type: 'image/png' });
const PNG_URL = `data:image/png;base64,${Buffer.from('png bytes').toString('base64')}`;
const none = new File([], '');

test('a multipart save stores the signature with the text settings, and the page previews it', async () => {
	const saved = await actions.default(
		event(await post({ signature: png }, { COMPANY_NAME: 'Otro nombre' }))
	);
	expect(saved).toMatchObject({ saved: true });
	expect(await getSignature(db, ADMIN)).toBe(PNG_URL);
	const data = await load(event() as never);
	expect(data).toMatchObject({ settings: { COMPANY_NAME: 'Otro nombre' } });
	const body = render(Page, { props: { data, form: saved } as never }).body;
	expect(body).toContain(`src="${PNG_URL}"`);
	expect(body).toContain('Firma de la cuenta de cobro');
	expect(body).toContain('Quitar firma');
	expect(body).toContain('multipart/form-data');
});

test('with no file the signature stays; «Quitar firma» clears it', async () => {
	await actions.default(event(await post({ signature: png })));
	await actions.default(event(await post({ signature: none })));
	expect(await getSignature(db, ADMIN)).toBe(PNG_URL);
	await actions.default(event(await post({ signature: none, clearSignature: 'true' })));
	expect(await getSignature(db, ADMIN)).toBe('');
});

test('a refused text setting saves neither it nor the signature; a wrong file type shows on the field', async () => {
	const refused = await actions.default(
		event(await post({ signature: png }, { COMPANY_NAME: '' }))
	);
	expect(refused).toMatchObject({
		status: 400,
		data: { errors: { COMPANY_NAME: expect.any(String) } }
	});
	expect(await getSignature(db, ADMIN)).toBe('');
	const jpeg = new File(['x'], 'firma.jpg', { type: 'image/jpeg' });
	const wrongType = await actions.default(
		event(await post({ signature: jpeg }, { COMPANY_NAME: 'Otro nombre' }))
	);
	expect(wrongType).toMatchObject({
		status: 400,
		data: { errors: { RECEIVABLES_SIGNATURE: 'La firma debe ser una imagen PNG o SVG' } }
	});
	expect((await getSystemSettings(db, ['COMPANY'], ADMIN)).COMPANY_NAME).not.toBe('Otro nombre');
});
