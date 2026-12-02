import { render } from 'svelte/server';
import { withoutComments } from '$lib/test-html';
import { beforeEach, expect, test, vi } from 'vitest';
import { createFixture, DRIVER, MANAGER } from '$lib/server/db/fixture';
import { getOrderDetail } from '$lib/server/services/orders';
import { GET } from './detalle/+server';
import Page from './+page.svelte';

// The toast reads the payment just recorded from `?pago=`.
const state = vi.hoisted(() => ({ page: { url: new URL('http://localhost/despachos/1') } }));
vi.mock('$app/state', () => state);

const address = { address_1: 'Calle 10 # 43-12, El Poblado', address_2: null };
const BALANCE_NOTE = 'Saldo pendiente. No impide entregar.';

let db: D1Database;
let fixture: ReturnType<typeof createFixture>;
let orderInput: Record<string, unknown>;

beforeEach(async () => {
	fixture = createFixture();
	({ db } = fixture);
	const client = await fixture.contact({ full_name: 'Luz Marina Restrepo' });
	const product = await fixture.product({ name: 'Silla Tiffany dorada', rental_price: '2500' });
	orderInput = {
		client_id: client,
		event_date: '2026-08-15',
		delivery_date: '2026-08-14',
		pickup_date: '2026-08-16',
		rental_days: 2,
		delivery_attributes: { method: 'COMPANY_DELIVERY', time: '14:00', ...address },
		pickup_attributes: { method: 'COMPANY_PICKUP', time: '09:00', ...address },
		order_items: [{ product_id: product, qty: 10, unit_price: 2500 }],
		discount_percent: 0,
		transport_cost: 180000,
		deposit_amount: 200000
	};
});

function newOrder(overrides: object = {}): Promise<number> {
	return fixture.order({ ...orderInput, ...overrides });
}

// The detail as loaded with signal: the same JSON the page's universal load fetches.
async function detailAt(id: number, query = ''): Promise<string> {
	state.page.url = new URL(`http://localhost/despachos/${id}${query}`);
	const event = {
		locals: { user: DRIVER },
		params: { id: String(id) },
		platform: { env: { DB: db } }
	};
	const fetched: object = await (await GET(event as never)).json();
	const data = { ...fetched, capturedAt: null };
	return render(Page, { props: { data, form: null } as never }).body;
}

/** The «Totales» rows from «Total» down, as `label amount`, `(strong)` marking a strong one. */
function moneyRows(rendered: string): string[] {
	const body = withoutComments(rendered);
	const start = body.indexOf('<span>Transporte</span>');
	const totals = body.slice(start, body.indexOf('</ul>', start));
	return [
		...totals.matchAll(
			/<li class="detail-list__row--(\w+)[^"]*"><span>([^<]*)<\/span><span>([^<]*)<\/span>/g
		)
	].map(([, style, label, amount]) => `${label} ${amount}${'strong' === style ? ' (strong)' : ''}`);
}

test('«Totales» lists the statement’s rows under «Transporte», as the staff detail does', async () => {
	const id = await newOrder();
	await fixture.payment(id, { concept: 'INSTALLMENT', amount: '100.000' });
	await fixture.payment(id, { concept: 'SECURITY_DEPOSIT', amount: '50.000' });
	const body = await detailAt(id);
	expect(moneyRows(body)).toEqual([
		'Total $230.000 (strong)',
		'Pagado $100.000',
		'Saldo $130.000 (strong)',
		'Depósito acordado $200.000',
		'Depósito recibido $50.000'
	]);
	expect(body).toContain(BALANCE_NOTE);
});

test('a billed order before delivery: «Entregar cuenta de cobro Nº N» apart, and no «Saldo pendiente»', async () => {
	const id = await newOrder();
	await fixture.payment(id, { concept: 'INSTALLMENT', amount: '100.000' });
	const receivableId = await fixture.receivable([id]);
	const body = await detailAt(id);
	expect(moneyRows(body)).toEqual([
		'Total $230.000 (strong)',
		'Pagado $100.000',
		'Saldo $130.000 (strong)',
		`Cuenta de cobro Nº ${receivableId} `,
		'Depósito acordado $200.000',
		'Depósito recibido $0'
	]);
	expect(body).toContain(`Entregar cuenta de cobro Nº ${receivableId}`);
	expect(body).not.toContain(BALANCE_NOTE);
});

test('a delivered billed order only names its cuenta among the rows', async () => {
	const id = await newOrder({ status: 'DELIVERED' });
	await fixture.receivable([id]);
	const body = await detailAt(id);
	expect(body).not.toContain('Entregar cuenta de cobro');
	expect(body).not.toContain(BALANCE_NOTE);
});

test('a paid order says nothing about a pending Saldo', async () => {
	const id = await newOrder();
	await fixture.payment(id, { concept: 'INSTALLMENT', amount: '230.000' });
	expect(await detailAt(id)).not.toContain(BALANCE_NOTE);
});

test('the saved-payment toast reads the Saldo row', async () => {
	const id = await newOrder();
	const payment = await fixture.payment(id, { concept: 'INSTALLMENT', amount: '100.000' });
	expect(await detailAt(id, `?pago=${payment}`)).toMatch(
		/Pago registrado: \$100\.000 en efectivo · Recibo de caja # \d+\. Saldo \$130\.000\./
	);
});

test('the phone’s copy renders the rows without signal', async () => {
	const id = await newOrder();
	await fixture.payment(id, { concept: 'INSTALLMENT', amount: '100.000' });
	const order = await getOrderDetail(db, id, MANAGER);
	const data = { order, incidents: null, paymentConcepts: null, capturedAt: 1793020440 };
	state.page.url = new URL(`http://localhost/despachos/${id}`);
	const body = render(Page, { props: { data, form: null } as never }).body;
	expect(body).toContain('Sin señal');
	expect(moneyRows(body)).toEqual([
		'Total $230.000 (strong)',
		'Pagado $100.000',
		'Saldo $130.000 (strong)',
		'Depósito acordado $200.000',
		'Depósito recibido $0'
	]);
});
