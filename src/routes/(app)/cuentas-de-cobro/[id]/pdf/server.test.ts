import { isHttpError } from '@sveltejs/kit';
import { beforeEach, expect, test, vi } from 'vitest';
import type { Actor } from '#lib/server/actor.ts';
import { actorWith, createFixture, MANAGER, SALES } from '#lib/server/db/fixture.ts';
import { useTestEnvironment } from '#lib/server/test-workers.ts';
import { PDF_FALLBACK_MESSAGE } from '#lib/receivable-print.ts';
import { GET } from './+server';

let fixture: ReturnType<typeof createFixture>;
let quickAction: ReturnType<typeof vi.fn>;

beforeEach(() => {
	fixture = createFixture();
	quickAction = vi.fn(
		async () => new Response('%PDF-1.7 fake', { headers: { 'content-type': 'application/pdf' } })
	);
	useTestEnvironment({ DB: fixture.db, BROWSER: { quickAction } as unknown as BrowserRun });
});

async function cuenta() {
	const client = await fixture.contact({ full_name: 'Postobón S.A.' });
	const product = await fixture.product({ name: 'Silla', rental_price: '2500' });
	const order = await fixture.order({
		status: 'CONFIRMED',
		client_id: client,
		event_date: '2026-10-31',
		order_items: [{ product_id: product, qty: 10, unit_price: 2500 }]
	});
	const id = await fixture.receivable([order]);
	const row = await fixture.db
		.prepare('select public_token from receivables where id = ?')
		.bind(id)
		.first<{ public_token: string }>();
	return { id, token: String(row?.public_token) };
}

function download(id: number | string, user: Actor | null = SALES) {
	return GET({
		locals: { user },
		params: { id: String(id) },
		url: new URL(`https://app.consueloc.com/cuentas-de-cobro/${id}/pdf`),
		request: new Request(`https://app.consueloc.com/cuentas-de-cobro/${id}/pdf`, {
			headers: { cookie: 'session=secret' }
		})
	} as never);
}

test('users outside the receivables policy get a 403 and nothing is rendered', async () => {
	const { id } = await cuenta();
	for (const user of [actorWith('WAREHOUSE'), actorWith('DRIVER')]) {
		await expect(download(id, user)).rejects.toSatisfy((thrown) => isHttpError(thrown, 403));
	}
	await expect(download(id, null)).rejects.toSatisfy((thrown) => isHttpError(thrown, 401));
	expect(quickAction).not.toHaveBeenCalled();
});

test('an unknown cuenta is a 404', async () => {
	await expect(download(999)).rejects.toSatisfy((thrown) => isHttpError(thrown, 404));
});

test('it sends the absolute token URL and the proven options, with no cookie, and answers a named PDF', async () => {
	const { id, token } = await cuenta();
	const response = await download(id, MANAGER);
	expect(quickAction).toHaveBeenCalledExactlyOnceWith('pdf', {
		url: `https://app.consueloc.com/mi-cuenta-de-cobro/${token}`,
		gotoOptions: { waitUntil: 'networkidle0', timeout: 30000 },
		pdfOptions: {
			format: 'letter',
			printBackground: true,
			preferCSSPageSize: true,
			margin: { top: '0', right: '0', bottom: '0', left: '0' }
		}
	});
	expect(JSON.stringify(quickAction.mock.calls[0])).not.toMatch(/cookie|secret/i);
	expect(response.status).toBe(200);
	expect(response.headers.get('content-type')).toBe('application/pdf');
	const disposition = response.headers.get('content-disposition') ?? '';
	expect(decodeURIComponent(disposition.match(/filename\*=UTF-8''(.+)$/)?.[1] ?? '')).toBe(
		`Cuenta de cobro Nº ${id}.pdf`
	);
	expect(await response.text()).toBe('%PDF-1.7 fake');
});

test('a binding failure answers a 502 with the try-again message', async () => {
	const { id } = await cuenta();
	for (const failure of [
		() => Promise.reject(new Error('timeout')),
		async () => new Response('{"success":false}', { status: 429 })
	]) {
		quickAction.mockImplementationOnce(failure);
		const response = await download(id);
		expect(response.status).toBe(502);
		expect(((await response.json()) as { message: string }).message).toBe(PDF_FALLBACK_MESSAGE);
	}
});

test('a render that never answers ends in the 502 instead of hanging', async () => {
	const { id } = await cuenta();
	vi.useFakeTimers();
	try {
		quickAction.mockImplementationOnce(() => new Promise(() => {}));
		const pending = download(id);
		await vi.advanceTimersByTimeAsync(60000);
		expect((await pending).status).toBe(502);
	} finally {
		vi.useRealTimers();
	}
});

test('a missing browser binding answers the 502', async () => {
	const { id } = await cuenta();
	useTestEnvironment({ DB: fixture.db });
	expect((await download(id)).status).toBe(502);
});
