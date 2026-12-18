import { isHttpError } from '@sveltejs/kit';
import { render } from 'svelte/server';
import { beforeEach, expect, test } from 'vitest';
import { ADMIN, createFixture, MANAGER, SALES } from '#lib/server/db/fixture.ts';
import { useTestEnvironment } from '#lib/server/test-workers.ts';
import { getBreB } from '#lib/server/services/settings.ts';
import { actions, load } from './+page.server';
import Page from './+page.svelte';

let db: D1Database;

beforeEach(() => {
	({ db } = createFixture());
	useTestEnvironment({ DB: db });
});

const event = (user: unknown, request?: Request) => ({ locals: { user }, request }) as never;

function post(fields: Record<string, string | File>) {
	const body = new FormData();
	for (const [name, value] of Object.entries(fields)) {
		body.set(name, value);
	}
	return new Request('http://localhost/configuracion/bre-b', { method: 'POST', body });
}

const png = new File([Buffer.from('png bytes')], 'qr.png', { type: 'image/png' });
const PNG_URL = `data:image/png;base64,${Buffer.from('png bytes').toString('base64')}`;

test('only ADMIN and MANAGER open the page', async () => {
	expect(await load(event(MANAGER) as never)).toEqual({ breB: { qr: '', key: '' } });
	const refusal = await Promise.resolve(load(event(SALES) as never)).catch((caught) => caught);
	expect(isHttpError(refusal, 403)).toBe(true);
});

test('uploading a QR with a llave saves both and previews the saved QR', async () => {
	const saved = await actions.default(event(ADMIN, post({ qr: png, key: ' @consuelo ' })));
	expect(saved).toEqual({ saved: true, breB: { qr: PNG_URL, key: '@consuelo' } });
	const data = await load(event(ADMIN) as never);
	const body = render(Page, { props: { data, form: saved } as never }).body;
	expect(body).toContain(`src="${PNG_URL}"`);
	expect(body).toContain('@consuelo');
	expect(body).toContain('Quitar QR');
});

test('saving the llave alone keeps the QR; «Quitar QR» clears it', async () => {
	await actions.default(event(ADMIN, post({ qr: png, key: '@a' })));
	await actions.default(event(ADMIN, post({ qr: new File([], ''), key: '@b' })));
	expect(await getBreB(db, ADMIN)).toEqual({ qr: PNG_URL, key: '@b' });
	await actions.default(event(ADMIN, post({ qr: new File([], ''), key: '@b', clearQr: 'true' })));
	expect(await getBreB(db, ADMIN)).toEqual({ qr: '', key: '@b' });
});

test('a wrong file type or a long llave fails with its error and saves nothing', async () => {
	const jpeg = new File(['x'], 'qr.jpg', { type: 'image/jpeg' });
	const wrongType = await actions.default(event(ADMIN, post({ qr: jpeg, key: '' })));
	expect(wrongType).toMatchObject({ status: 400, data: { errors: { qr: expect.any(String) } } });
	const longKey = await actions.default(
		event(ADMIN, post({ qr: new File([], ''), key: 'a'.repeat(51) }))
	);
	expect(longKey).toMatchObject({ status: 400, data: { errors: { key: expect.any(String) } } });
	expect(await getBreB(db, ADMIN)).toEqual({ qr: '', key: '' });
});
