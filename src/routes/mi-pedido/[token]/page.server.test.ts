import { isHttpError } from '@sveltejs/kit';
import { withoutComments } from '#lib/test-html.ts';
import type { DatabaseSync } from 'node:sqlite';
import { render } from 'svelte/server';
import { beforeEach, expect, onTestFinished, test, vi } from 'vitest';
import type { Actor } from '#lib/server/actor.ts';
import { ADMIN, createFixture, DRIVER, MANAGER, SALES, WAREHOUSE } from '#lib/server/db/fixture.ts';
import { useTestEnvironment } from '#lib/server/test-workers.ts';
import { createPublicToken } from '#lib/server/public-token.ts';
import { getPublicToken, type OrderStatus } from '#lib/server/services/orders.ts';
import { getSourceQuoteId } from '#lib/server/services/quotes.ts';
import {
	getSystemSettings,
	updateBreB,
	updateSystemSettings,
	updateTerms
} from '#lib/server/services/settings.ts';
import { handle } from '../../../hooks.server';
import { load as loadLayout } from './+layout.server';
import { load } from './+page.server';
import Page from './+page.svelte';

let db: D1Database;
let database: DatabaseSync;
let fixture: ReturnType<typeof createFixture>;
let TIFFANY: number;

beforeEach(async () => {
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime(new Date('2026-10-28T15:00:00Z'));
	onTestFinished(() => {
		vi.useRealTimers();
	});
	fixture = createFixture();
	useTestEnvironment({ DB: fixture.db });
	({ db, database } = fixture);
	TIFFANY = await fixture.product({ name: 'Silla Tiffany dorada', rental_price: '2500' });
	const values = await getSystemSettings(db, ['COMPANY'], MANAGER);
	const form = { ...values, COMPANY_WHATSAPP: '573105550142' };
	await updateSystemSettings(db, { modules: ['COMPANY'], values: form }, MANAGER);
});

type Seed = {
	status?: OrderStatus;
	eventDate?: string;
	depositAmount?: number;
	whatsapp?: string;
	observations?: string;
};

async function create({
	status = 'CONFIRMED',
	eventDate = '2026-10-31',
	depositAmount = 0,
	whatsapp,
	observations
}: Seed = {}): Promise<{ id: number; token: string }> {
	const client = await fixture.contact({
		full_name: 'Luz Marina Restrepo',
		phone: '310 442 8890',
		...(undefined === whatsapp ? {} : { whatsapp })
	});
	const trip = { time: '14:00', address_1: 'Cra 43A #18-95', address_2: null };
	const id = await fixture.order({
		status,
		client_id: client,
		event_date: eventDate,
		delivery_date: eventDate,
		pickup_date: eventDate,
		rental_days: 1,
		delivery_attributes: { ...trip, method: 'COMPANY_DELIVERY' },
		pickup_attributes: { ...trip, method: 'COMPANY_PICKUP' },
		order_items: [{ product_id: TIFFANY, qty: 10, unit_price: 2500 }],
		deposit_amount: depositAmount,
		...(undefined === observations ? {} : { observations })
	});
	return { id, token: String(await getPublicToken(db, id, SALES)) };
}

function open(token: string, user: Actor | null = null) {
	const event = { locals: { user }, params: { token } };
	return load(event as never);
}

const isUnavailable = (thrown: unknown) =>
	isHttpError(thrown, 404) && 'Este pedido ya no está disponible' === thrown.body.message;

type Menu = { label: string; href: string | null; disabled: boolean }[];

const menuOf = async (token: string, user: Actor) =>
	((await open(token, user)) as { menu: Menu }).menu.map(({ label, href, disabled }) => [
		label,
		disabled ? 'disabled' : href
	]);

test('a signed-in user stays on the client page and gets the menu: sales, the rest by role', async () => {
	const { id, token } = await create();
	const quote = `/cotizaciones/${Number(await getSourceQuoteId(db, id, SALES))}`;
	for (const user of [SALES, MANAGER, ADMIN]) {
		expect(await open(token, user)).toMatchObject({ order: { id } });
		expect(await menuOf(token, user)).toEqual([
			['Ir a la cotización', quote],
			['Ir al pedido', `/pedidos/${id}`],
			['Ir al despacho', `/despachos/${id}`],
			['Ir a la cuenta de cobro', 'disabled']
		]);
	}
	for (const user of [WAREHOUSE, DRIVER]) {
		expect(await menuOf(token, user)).toEqual([
			['Ir a la cotización', 'disabled'],
			['Ir al pedido', 'disabled'],
			['Ir al despacho', `/despachos/${id}`],
			['Ir a la cuenta de cobro', 'disabled']
		]);
	}
});

test('the menu links the quote behind the order and its cuenta de cobro', async () => {
	const { id, token } = await create();
	const receivableId = await fixture.receivable([id]);
	const quoteId = Number(await getSourceQuoteId(db, id, SALES));
	const menu = await menuOf(token, SALES);
	expect(menu[0]).toEqual(['Ir a la cotización', `/cotizaciones/${quoteId}`]);
	expect(menu[3]).toEqual(['Ir a la cuenta de cobro', `/cuentas-de-cobro/${receivableId}`]);
	expect((await menuOf(token, WAREHOUSE))[3]).toEqual(['Ir a la cuenta de cobro', 'disabled']);
});

test('signed in, the page renders the «⋯» menu; signed out, none', async () => {
	const { token } = await create();
	const signedIn = render(Page, { props: { data: await open(token, SALES) } as never }).body;
	expect(signedIn).toContain('Ir al pedido');
	expect(signedIn).toContain('Ir al despacho');
	const signedOut = render(Page, { props: { data: await open(token) } as never }).body;
	expect(signedOut).not.toContain('Ir al pedido');
});

test('an event 31 days past: the same 404 for the employee as for the client', async () => {
	const old = await create({ status: 'COMPLETED', eventDate: '2026-09-27' });
	await expect(open(old.token, SALES)).rejects.toSatisfy(isUnavailable);
	await expect(open(old.token)).rejects.toSatisfy(isUnavailable);
});

test('an unknown token or an id: the same 404, with a session or without', async () => {
	const { id } = await create();
	for (const token of [createPublicToken(), String(id)]) {
		await expect(open(token, SALES)).rejects.toSatisfy(isUnavailable);
		await expect(open(token)).rejects.toSatisfy(isUnavailable);
	}
});

test("the load sends neither the client's phone nor username: its keys, listed", async () => {
	const { token } = await create({ whatsapp: 'LuzMarina10' });
	const data = (await open(token)) as { order: object; terms: string };
	expect(Object.keys(data)).toEqual(['order', 'terms']);
	expect(Object.keys(data.order).sort()).toEqual(
		[
			'id',
			'status',
			'clientName',
			'eventDate',
			'rentalDays',
			'delivery',
			'pickup',
			'items',
			'itemsTotal',
			'discount',
			'transportCost',
			'orderTotal',
			'depositAmount',
			'observations',
			'depositHeld',
			'receivableId',
			'money',
			'breB'
		].sort()
	);
	const shown = JSON.stringify(data).toLowerCase();
	for (const hidden of ['3104428890', 'luzmarina10', 'whatsapp', 'phone']) {
		expect(shown).not.toContain(hidden);
	}
});

type MovementKind = { concept: string; refundConcept: string };
const DEPOSIT: MovementKind = { concept: 'SECURITY_DEPOSIT', refundConcept: 'DEPOSIT_REFUND' };
const INSTALLMENT: MovementKind = { concept: 'INSTALLMENT', refundConcept: 'INSTALLMENT_REFUND' };

async function pay(orderId: number, { concept, refundConcept }: MovementKind, amount: number) {
	await fixture.payment(orderId, {
		concept: amount > 0 ? concept : refundConcept,
		amount: String(Math.abs(amount))
	});
}

async function pageWith(
	status: string,
	depositAmount: number,
	{ deposits = [], installments = [] }: { deposits?: number[]; installments?: number[] } = {}
) {
	const { id, token } = await create({ status: status as OrderStatus, depositAmount });
	for (const amount of deposits) {
		await pay(id, DEPOSIT, amount);
	}
	for (const amount of installments) {
		await pay(id, INSTALLMENT, amount);
	}
	return render(Page, { props: { data: await open(token) } as never }).body;
}

function moneyRows(rendered: string): string[] {
	const body = withoutComments(rendered);
	const from = body.indexOf('<span>Transporte</span>');
	return [
		...body
			.slice(from, body.indexOf('</ul>', from))
			.matchAll(
				/<li class="detail-list__row--(\w+)[^"]*"><span>([^<]*)<\/span><span[^>]*>([^<]*)<\/span>/g
			)
	].map(([, style, label, amount]) => `${label} ${amount}${'strong' === style ? ' (strong)' : ''}`);
}

test('«Totales» lists the statement’s rows under «Transporte», the deposit as two rows', async () => {
	const body = await pageWith('CONFIRMED', 50000, { deposits: [20000], installments: [10000] });
	expect(moneyRows(body)).toEqual([
		'Total $25.000 (strong)',
		'Pagado $10.000',
		'Saldo $15.000 (strong)',
		'Depósito de garantía acordado $50.000',
		'Depósito de garantía recibido $20.000'
	]);
	expect(body).not.toContain('de $50.000');
});

test('the pickup speaks to the client as «tú»', async () => {
	const body = await pageWith('CONFIRMED', 0);
	expect(body).toContain('Recogida en tu evento');
	expect(body).not.toContain('su evento');
});

test('received is net of «Devolución de depósito»', async () => {
	const body = await pageWith('CONFIRMED', 50000, { deposits: [50000, -30000] });
	expect(moneyRows(body)).toContain('Depósito de garantía recibido $20.000');
});

test('an order with no deposit still reads both deposit rows, at $0', async () => {
	expect(moneyRows(await pageWith('CONFIRMED', 0)).slice(-2)).toEqual([
		'Depósito de garantía acordado $0',
		'Depósito de garantía recibido $0'
	]);
});

test('a CANCELLED order reads «A favor del cliente», Pagado plus the deposit received, never «Saldo»', async () => {
	const body = await pageWith('CANCELLED', 50000, {
		deposits: [50000],
		installments: [20000, -10000]
	});
	expect(moneyRows(body)).toEqual([
		'Total $25.000 (strong)',
		'Pagado $10.000',
		'A favor del cliente $60.000 (strong)',
		'Depósito de garantía acordado $50.000',
		'Depósito de garantía recibido $50.000'
	]);
	expect(body).not.toContain('Saldo');
});

test('an order paid above its total reads a negative Saldo, with no note of its own', async () => {
	const body = await pageWith('CONFIRMED', 0, { installments: [30000] });
	expect(moneyRows(body)).toContain('Saldo −$5.000 (strong)');
	expect(body).not.toContain('a su favor');
	expect(body).not.toContain('más del total');
});

test('a billed order reads «Cuenta de cobro Nº N», with no amount, and its own Pagado and Saldo', async () => {
	const { id, token } = await create();
	await pay(id, INSTALLMENT, 10000);
	const receivableId = await fixture.receivable([id]);
	const body = render(Page, { props: { data: await open(token) } as never }).body;
	expect(moneyRows(body)).toEqual([
		'Total $25.000 (strong)',
		'Pagado $10.000',
		'Saldo $15.000 (strong)',
		`Cuenta de cobro Nº ${receivableId} `,
		'Depósito de garantía acordado $0',
		'Depósito de garantía recibido $0'
	]);
	expect(body).not.toContain('Saldo pendiente en cuenta de cobro');
});

test('with no session, the page, writing nothing: events and sessions unchanged', async () => {
	const { id, token } = await create();
	const count = (table: string) =>
		database.prepare(`select count(*) as total from ${table}`).get()?.total;
	const before = [count('events'), count('sessions')];
	expect(await open(token)).toMatchObject({ order: { id, status: 'CONFIRMED' } });
	expect([count('events'), count('sessions')]).toEqual(before);
});

test("the terms under the order: rendered by renderTerms' rules, empty while there are none", async () => {
	const { token } = await create();
	expect(await open(token)).toMatchObject({ terms: '' });
	const text = '## Depósito\n\nSe devuelve **al recoger**. <script>alert(1)</script>';
	expect(await updateTerms(db, { text }, MANAGER)).toEqual({ ok: true });
	expect(await open(token)).toMatchObject({
		terms:
			'<h2>Depósito</h2>\n<p>Se devuelve <strong>al recoger</strong>. &lt;script&gt;alert(1)&lt;/script&gt;</p>\n'
	});
});

test("the WhatsApp message carries the page's own URL, from the request's origin", async () => {
	const { token } = await create();
	for (const path of [`/mi-pedido/${token}`, `/mi-pedido/${createPublicToken()}`]) {
		const url = new URL(`https://pedidos.example.com${path}`);
		const data = await loadLayout({ url } as never);
		const href = new URL(String(data?.whatsAppHref));
		expect(`${href.origin}${href.pathname}`).toBe('https://wa.me/573105550142');
		expect(href.searchParams.get('text')).toBe(
			`Hola. Tengo una duda con mi pedido https://pedidos.example.com${path}`
		);
	}
});

test('the client page never leaks its token, is never indexed and never kept', async () => {
	const respond = async (routeId: string) => {
		const event = {
			url: new URL('https://app.example.com/mi-pedido/token'),
			cookies: { get: () => undefined },
			locals: {},
			route: { id: routeId }
		};
		return handle({ event: event as never, resolve: async () => new Response('') });
	};
	const headers = Object.fromEntries((await respond('/mi-pedido/[token]')).headers);
	expect(headers).toMatchObject({
		'referrer-policy': 'no-referrer',
		'x-robots-tag': 'noindex',
		'cache-control': 'private, no-store'
	});
	expect((await respond('/login')).headers.get('x-robots-tag')).toBeNull();
});

const QR = `data:image/png;base64,${Buffer.from('png').toString('base64')}`;

test.each([
	{ name: 'QR and llave', breB: { qr: QR, key: '@consuelo' }, hasQr: true, hasKey: true },
	{ name: 'llave only', breB: { qr: '', key: '@consuelo' }, hasQr: false, hasKey: true },
	{ name: 'no llave', breB: { qr: QR, key: '' }, hasQr: false, hasKey: false }
])('Bre-B block, $name, sits under the totals in every state', async ({ breB, hasQr, hasKey }) => {
	await updateBreB(db, breB, MANAGER);
	expect(await updateTerms(db, { text: 'Reglas del alquiler' }, MANAGER)).toEqual({ ok: true });
	for (const status of ['CONFIRMED', 'DELIVERED', 'COMPLETED', 'CANCELLED'] as const) {
		const { token } = await create({ status, observations: 'Portón blanco' });
		const body = withoutComments(
			render(Page, { props: { data: await open(token) } as never }).body
		);
		expect(body.includes('alt="Bre-B"')).toBe(hasKey);
		expect(body.includes(`src="${QR}"`)).toBe(hasQr);
		expect(body.includes('Llave: @consuelo')).toBe(hasKey);
		if (hasKey) {
			const breBAt = body.indexOf('alt="Bre-B"');
			expect(breBAt).toBeGreaterThan(body.lastIndexOf('Totales'));
			expect(breBAt).toBeGreaterThan(body.lastIndexOf('</ul>') - 1);
			const later = ['Observaciones', 'Portón blanco', 'Términos y condiciones'];
			expect(later.map((text) => body.indexOf(text) > breBAt)).toEqual([true, true, true]);
		}
	}
});

test('the head names the order and the event day for the WhatsApp preview, with no name or amount', async () => {
	const { id, token } = await create({ eventDate: '2026-10-31', depositAmount: 50000 });
	const { head } = render(Page, { props: { data: await open(token) } as never });
	expect(head).toContain(
		`<meta property="og:title" content="Tu pedido #${id} · Banquetes Consuelo C"/>`
	);
	expect(head).toMatch(/<meta property="og:description" content="Evento el [^"]*31[^"]*"\/>/);
	expect(head).not.toContain('Luz Marina');
	expect(head).not.toContain('Cra 43A');
	expect(head).not.toContain('$');
});
