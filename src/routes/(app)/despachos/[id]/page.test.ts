import { render } from 'svelte/server';
import { BANNER_FIRST, FORM_IS_NOVALIDATE, withoutComments } from '#lib/test-html.ts';
import { beforeEach, expect, test, vi } from 'vitest';
import type { Actor } from '#lib/server/actor.ts';
import type { Role } from '#lib/roles.ts';
import { ADMIN, createFixture, DRIVER, MANAGER, SALES, WAREHOUSE } from '#lib/server/db/fixture.ts';
import { useTestEnvironment } from '#lib/server/test-workers.ts';
import { getTodaysDate } from '#lib/datetime.ts';
import { ROLE_REFUSED } from '#lib/allows.ts';
import {
	createExtension,
	getDespachosAllows,
	getOrderDetail,
	updateOrder
} from '#lib/server/services/orders.ts';
import { GET } from './detalle/+server';
import { actions } from './+page.server';
import { load } from './+page';
import Page from './+page.svelte';

const state = vi.hoisted(() => ({ page: { url: new URL('http://localhost/despachos/1') } }));
vi.mock('$app/state', () => state);
vi.mock('svelte/reactivity/window', () => ({ online: { current: true } }));

const address = { address_1: 'Calle 10 # 43-12, El Poblado', address_2: null };
const NO_COOKIES = { get: () => undefined, delete: () => {} };
const BALANCE_NOTE = 'Saldo pendiente. No impide entregar.';

function lines(body: string): string[] {
	return [...body.matchAll(/money-line--(\w+)[^>]*>([^<]*)<b>([^<]*)<\/b>/g)].map(
		([, kind, label, amount]) => `${kind}: ${label}${amount}`
	);
}

let db: D1Database;
let fixture: ReturnType<typeof createFixture>;
let orderInput: Record<string, unknown>;

beforeEach(async () => {
	fixture = createFixture();
	useTestEnvironment({ DB: fixture.db });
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

async function savedAs(id: number, actor: Actor, fields: Record<string, unknown>): Promise<number> {
	const result = await fixture.paymentAs(id, actor, fields);
	if (!result.ok) {
		throw new Error(`Payment not saved: ${result.message}`);
	}
	return result.id;
}

function renderPage(
	data: object,
	roles: Role[] = DRIVER.roles,
	form: object | null = null
): string {
	return render(Page, { props: { data: { roles, ...data }, form } as never }).body;
}

async function detailAt(id: number, query = '', user: Actor = DRIVER): Promise<string> {
	return detailWith(id, { query, user, form: null });
}

type DetailOptions = { query: string; user: Actor; form: object | null; warning?: string };

async function detailWith(
	id: number,
	{ query, user, form, warning }: DetailOptions
): Promise<string> {
	state.page.url = new URL(`http://localhost/despachos/${id}${query}`);
	const event = {
		locals: { user },
		params: { id: String(id) },
		cookies: { get: () => warning, delete: () => {} },
		url: state.page.url
	};
	const fetched: object = await (await GET(event as never)).json();
	return renderPage({ ...fetched, capturedAt: null }, user.roles, form);
}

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

test('a reschedule’s shortage warning shows as a warning notice; the detail alone shows none', async () => {
	const id = await newOrder();
	expect(await detailAt(id)).not.toContain('Se guardó');
	const warning = 'Faltan 5 Silla Tiffany dorada para esas fechas';
	const warned = withoutComments(
		await detailWith(id, { query: '', user: DRIVER, form: null, warning })
	);
	expect(warned).toMatch(/notice--warning[^>]*>\s*Se guardó\. Faltan 5 Silla Tiffany dorada/);
});

test('«Totales» lists the statement’s rows under «Transporte», as the staff detail does', async () => {
	const id = await newOrder();
	await fixture.payment(id, { concept: 'INSTALLMENT', amount: '100.000' });
	await fixture.payment(id, { concept: 'SECURITY_DEPOSIT', amount: '50.000' });
	const body = await detailAt(id);
	expect(moneyRows(body)).toEqual([
		'Total $230.000 (strong)',
		'Pagado $100.000',
		'Saldo $130.000 (strong)',
		'Depósito acordado $200.000 · recibido $50.000'
	]);
	expect(lines(body)).toEqual(['collect: Cobrar $280.000', 'return: Devolver depósito $50.000']);
	expect(body).toContain('Cobrar <b>$280.000</b> · saldo $130.000 + depósito $150.000');
	expect(body).not.toContain(BALANCE_NOTE);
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
		'Depósito acordado $200.000 · recibido $0'
	]);
	expect(lines(body)).toEqual([
		`receivable: Entregar cuenta de cobro Nº ${receivableId}`,
		'collect: Cobrar $200.000'
	]);
	expect(body).not.toContain(BALANCE_NOTE);
});

test('a delivered billed order names its cuenta only among the rows, its deposit still to collect and return', async () => {
	const id = await newOrder({ status: 'DELIVERED' });
	await fixture.payment(id, { concept: 'SECURITY_DEPOSIT', amount: '50.000' });
	await fixture.receivable([id]);
	const body = await detailAt(id);
	expect(lines(body)).toEqual(['collect: Cobrar $150.000', 'return: Devolver depósito $50.000']);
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

test('the saved-payment toast of a billed order names its receipt and no Saldo', async () => {
	const id = await newOrder();
	await fixture.receivable([id]);
	const payment = await fixture.payment(id, { concept: 'SECURITY_DEPOSIT', amount: '200.000' });
	const body = await detailAt(id, `?pago=${payment}`);
	expect(body).toMatch(
		/Pago registrado: \$200\.000 en efectivo · Recibo de caja # \d+\.(?! Saldo)/
	);
});

test('the saved-payment toast adds «Tienes $X por entregar» for the Driver who saved cash, not for a transfer or a Manager', async () => {
	const id = await newOrder();
	const driver = await fixture.employee({ roles: ['DRIVER'] });
	const manager = await fixture.employee({ roles: ['MANAGER'] });
	const cash = await savedAs(id, driver, { concept: 'INSTALLMENT', amount: '100.000' });
	const body = await detailAt(id, `?pago=${cash}`, driver);
	expect(body).toMatch(/<a href="\/efectivo\/\d+">\s*Tienes \$100\.000 por entregar\s*<\/a>/);
	const transfer = await savedAs(id, driver, {
		concept: 'INSTALLMENT',
		amount: '30.000',
		payment_method: 'TRANSFER'
	});
	const byTransfer = await detailAt(id, `?pago=${transfer}`, driver);
	expect(byTransfer).toContain('por transferencia');
	expect(byTransfer).not.toContain('por entregar');
	const office = await savedAs(id, manager, { concept: 'INSTALLMENT', amount: '20.000' });
	const asManager = await detailAt(id, `?pago=${office}`, manager);
	expect(asManager).toContain('Pago registrado');
	expect(asManager).not.toContain('por entregar');
});

test('the phone’s copy renders the rows without signal', async () => {
	const id = await newOrder();
	await fixture.payment(id, { concept: 'INSTALLMENT', amount: '100.000' });
	const order = await getOrderDetail(db, id, MANAGER);
	const data = { order, incidents: null, capturedAt: 1793020440 };
	state.page.url = new URL(`http://localhost/despachos/${id}`);
	const body = renderPage(data);
	expect(body).toContain('Sin señal');
	expect(moneyRows(body)).toEqual([
		'Total $230.000 (strong)',
		'Pagado $100.000',
		'Saldo $130.000 (strong)',
		'Depósito acordado $200.000 · recibido $0'
	]);
});

function postTo(
	action: 'agregarNota' | 'cambiarNota' | 'avanzar',
	actor: Actor,
	{ id, ...fields }: { id: number; [field: string]: string | number }
) {
	const body = new URLSearchParams(fields as Record<string, string>);
	const event = {
		locals: { user: actor },
		params: { id: String(id) },
		request: new Request('http://localhost', { method: 'POST', body })
	};
	return actions[action](event as never);
}

test.each([WAREHOUSE, DRIVER])(
	'«Notas internas» follows «Productos» in the DOM, and «Agregar nota» adds to it',
	async (actor) => {
		const id = await newOrder();
		expect(await postTo('agregarNota', actor, { id, text: 'Faltan copas' })).toEqual({
			noteAdded: true
		});
		const html = withoutComments(await detailAt(id));
		expect(html).toContain('Agregar nota');
		expect(html).toContain('Notas internas (1)');
		expect(html).toContain('Faltan copas');
		expect(html.indexOf('Notas internas')).toBeGreaterThan(html.indexOf('Productos ('));
		expect(html).not.toContain('screen__action');
	}
);

test('the author changes their nota from Despachos; another login is refused', async () => {
	const id = await newOrder();
	await postTo('agregarNota', WAREHOUSE, { id, text: 'Faltan copas' });
	const [note] = (await getOrderDetail(db, id, MANAGER))?.notes ?? [];
	const change = { id, note_id: String(note.id), text: 'Faltan 12 copas' };
	expect(await postTo('cambiarNota', DRIVER, change)).toMatchObject({ status: 400 });
	expect(await postTo('cambiarNota', WAREHOUSE, change)).toEqual({ noteChanged: true });
});

test('«Marcar como …» starts with an empty note that replaces nothing, and a note becomes a nota', async () => {
	const id = await newOrder();
	const html = withoutComments(await detailAt(id));
	expect(html).not.toContain('Reemplaza la nota');
	expect(
		await postTo('avanzar', WAREHOUSE, { id, status: 'PICKED', notes: 'Faltó un mantel' })
	).toEqual({
		advanced: true
	});
	expect(withoutComments(await detailAt(id))).toContain('Faltó un mantel');
});

test('the phone’s copy shows the thread, with «Agregar nota» and «Cambiar» disabled', async () => {
	const id = await newOrder();
	await postTo('agregarNota', DRIVER, { id, text: 'Faltan copas' });
	const order = await getOrderDetail(db, id, DRIVER);
	const data = { order, incidents: null, capturedAt: 1793020440 };
	state.page.url = new URL(`http://localhost/despachos/${id}`);
	const body = withoutComments(renderPage(data));
	expect(body).toContain('Faltan copas');
	expect(body).toMatch(
		/<button[^>]*disabled[^>]*>\s*<svg[^]*?<\/svg>\s*(<span[^>]*>)?\s*Agregar nota/
	);
	expect(body).toMatch(/<button[^>]*disabled[^>]*>\s*Cambiar/);
});

test('the phone’s copy shows the observaciones after «Evento», read-only', async () => {
	const id = await newOrder({ observations: 'Incluye montaje' });
	const order = await getOrderDetail(db, id, DRIVER);
	const data = { order, incidents: null, capturedAt: 1793020440 };
	state.page.url = new URL(`http://localhost/despachos/${id}`);
	const body = withoutComments(renderPage(data));
	expect(body.indexOf('Observaciones para el cliente')).toBeGreaterThan(
		body.indexOf('Fecha del evento')
	);
	expect(body).toMatch(/Incluye montaje[^]*Las ve el cliente en su enlace y en la impresión/);
});

test('«Productos» lists the lines by name, each «Nombre × cantidad» over its «c/u · días»', async () => {
	const mantel = await fixture.product({ name: 'mantel blanco', rental_price: '8000' });
	const arbol = await fixture.product({ name: 'Árbol de luces', rental_price: '30000' });
	const [chairs] = orderInput.order_items as object[];
	const lines = [
		chairs,
		{ product_id: mantel, qty: 4, unit_price: 8000 },
		{ product_id: arbol, qty: 1, unit_price: 25000 }
	];
	const body = withoutComments(await detailAt(await newOrder({ order_items: lines })));
	const shown = body.matchAll(/([^<>]+?) <b>× (\d+)<\/b>/g);
	expect([...shown].map(([, name, qty]) => `${name.trim()} × ${qty}`)).toEqual([
		'Árbol de luces × 1',
		'mantel blanco × 4',
		'Silla Tiffany dorada × 10'
	]);
	expect(body).toMatch(
		/Árbol de luces <b>× 1<\/b>\s*<span class="meta[^"]*">\$25\.000 c\/u · 2 días<\/span>/
	);
	expect(body).toMatch(
		/<li class="detail-list__row--plain[^"]*"><label[^>]*><input[^>]*\/> <span[^>]*>Árbol/
	);
});

const MENU = [
	'Historial',
	'Ver en Pedidos',
	'Programar despacho/recogida',
	'Reportar novedad',
	'Agregar nota'
];

function positions(html: string, labels: string[]): number[] {
	return labels.map((label) => html.indexOf(label));
}

test.each([DRIVER, MANAGER])(
	'«⋯» keeps its groups without «Marcar como …» or «Cobrar o devolver», and no «Imprimir», for %#',
	async (user) => {
		const id = await newOrder({ status: 'DELIVERED' });
		const html = withoutComments(await detailAt(id, '', user));
		expect(html).not.toContain('Imprimir');
		expect(html).not.toContain('/impresion');
		expect(html).toContain('Marcar como En ruta de recogida');
		expect(html).not.toContain('screen__action');
		const menu = html.slice(html.indexOf('action-menu__list'), html.indexOf('</ul>'));
		expect(menu).not.toContain('Marcar como');
		expect(menu).not.toContain('Cobrar o devolver');
		const at = positions(menu, MENU);
		expect(at.every((position) => 0 <= position)).toBe(true);
		expect(at).toEqual([...at].sort((first, second) => first - second));
	}
);

test.each(['COMPLETED', 'CANCELLED'])(
	'a %s order has no «Marcar como …» and no «Cambiar estado»',
	async (status) => {
		const html = withoutComments(await detailAt(await newOrder({ status })));
		expect(html).not.toContain('Marcar como');
		expect(html).not.toContain('Cambiar estado');
		expect(html).toContain(`Ahora: ${'COMPLETED' === status ? 'Completado' : 'Cancelado'}</p>`);
	}
);

test('state reasons grey «Cobrar o devolver» and «Reportar novedad» in place', async () => {
	const html = withoutComments(await detailAt(await newOrder({ status: 'CONFIRMED' })));
	expect(html).toContain(
		'Se registra solo con el pedido en ruta de entrega, entregado o en ruta de recogida.'
	);
	expect(html).toContain(
		'Se reporta solo con el pedido entregado, en ruta de recogida o completado.'
	);
});

test('without signal every «…» item and both next-step buttons are greyed with «Sin conexión.»', async () => {
	const id = await newOrder({ status: 'DELIVERED' });
	const order = await getOrderDetail(db, id, DRIVER);
	const data = {
		order,
		incidents: null,
		allows: null,
		capturedAt: 1793020440
	};
	state.page.url = new URL(`http://localhost/despachos/${id}`);
	const body = withoutComments(renderPage(data));
	expect(body).toContain('Las acciones necesitan señal.');
	expect(body.match(/Sin conexión\./g)?.length).toBeGreaterThanOrEqual(5);
	expect(body).toMatch(/<button[^>]*disabled[^>]*>Marcar como En ruta de recogida/);
	expect(body).toMatch(/<button[^>]*disabled[^>]*>Cobrar o devolver/);
});

test('the next-step block closes the screen: Productos, Totales and Notas, then «Marcar como …» after «Cobrar o devolver»', async () => {
	const id = await newOrder({ status: 'DELIVERED' });
	const html = withoutComments(await detailAt(id));
	const order = [
		'Productos (',
		'Totales',
		'Notas internas',
		'Siguiente paso',
		'Ahora: Entregado · Sigue: En ruta de recogida',
		'Cobrar o devolver',
		'Marcar como En ruta de recogida'
	];
	const at = positions(html, order);
	expect(at.every((position) => 0 <= position)).toBe(true);
	expect(at).toEqual([...at].sort((first, second) => first - second));
	expect(html.lastIndexOf('section-title')).toBeLessThan(html.indexOf('Siguiente paso'));
});

test('a WAREHOUSE login gets «Marcar como …» but no «Cobrar o devolver»', async () => {
	const id = await newOrder({ status: 'CONFIRMED' });
	const html = withoutComments(await detailAt(id, '', WAREHOUSE));
	expect(html).toContain('Siguiente paso');
	expect(html).toContain('Marcar como Separado');
	expect(html).not.toContain('Cobrar o devolver');
});

test('«Programar despacho/recogida» sits after the status item, greyed with its reason when no trip is left', async () => {
	const open = withoutComments(await detailAt(await newOrder({ status: 'DELIVERED' })));
	expect(open).toMatch(/<a[^>]*href="[^"]*\/fechas[^"]*"[^>]*>[^]*?Programar despacho\/recogida/);
	const done = withoutComments(await detailAt(await newOrder({ status: 'COMPLETED' })));
	expect(done).toMatch(/<button[^>]*disabled[^>]*>[^]*?Programar despacho\/recogida/);
	expect(done).toContain('Ya no hay viajes por programar.');
});

test('Ventas does not see «Programar despacho/recogida»', async () => {
	const id = await newOrder({ status: 'DELIVERED' });
	const event = {
		locals: { user: SALES },
		params: { id: String(id) },
		cookies: NO_COOKIES,
		url: new URL('http://localhost/')
	};
	const fetched: object = await (await GET(event as never)).json();
	const body = renderPage({ ...fetched, capturedAt: null }, SALES.roles);
	expect(body).not.toContain('Programar despacho/recogida');
});

test('without signal «Programar despacho/recogida» is greyed with «Sin conexión.»', async () => {
	const id = await newOrder({ status: 'DELIVERED' });
	const fetched: object = await (
		await GET({
			locals: { user: DRIVER },
			params: { id: String(id) },
			cookies: NO_COOKIES,
			url: new URL('http://localhost/')
		} as never)
	).json();
	state.page.url = new URL(`http://localhost/despachos/${id}`);
	const body = withoutComments(renderPage({ ...fetched, capturedAt: 1793020440 }));
	expect(body).toMatch(
		/<button[^>]*disabled[^>]*>[^]*?Programar despacho\/recogida[^]*?Sin conexión\./
	);
});

test('a paid order with its deposit in shows no money line', async () => {
	const id = await newOrder();
	await fixture.payment(id, { concept: 'INSTALLMENT', amount: '230.000' });
	await fixture.payment(id, { concept: 'SECURITY_DEPOSIT', amount: '200.000' });
	await fixture.payment(id, { concept: 'DEPOSIT_REFUND', amount: '200.000' });
	expect(lines(await detailAt(id))).toEqual([]);
});

test('«Cobrar o devolver» greys in place with the write’s reason, and opens /pagos back to this order', async () => {
	const early = withoutComments(await detailAt(await newOrder({ status: 'CONFIRMED' })));
	expect(early).toMatch(
		/<button[^>]*disabled[^>]*>[^]*?Cobrar o devolver[^]*?Se registra solo con el pedido en ruta de entrega/
	);
	const id = await newOrder({ status: 'DELIVERED' });
	const road = withoutComments(await detailAt(id));
	expect(road).toMatch(
		new RegExp(
			`<a[^>]*href="/pagos\\?pedido=${id}&amp;volver=%2Fdespachos%2F${id}"[^>]*>[^]*?Cobrar o devolver`
		)
	);
	expect(road).not.toMatch(/Registrar (pago|lo cobrado|devolución)/);
});

test('«Cobrar o devolver» keeps Despachos’ list search in its volver', async () => {
	const id = await newOrder({ status: 'DELIVERED' });
	const body = withoutComments(await detailAt(id, '?q=Laura'));
	expect(body).toContain(`volver=%2Fdespachos%2F${id}%3Fq%3DLaura`);
});

test('without signal «Cobrar o devolver» reads «Sin conexión.»', async () => {
	const id = await newOrder({ status: 'OUT_FOR_PICKUP' });
	const fetched: object = await (
		await GET({
			locals: { user: DRIVER },
			params: { id: String(id) },
			cookies: NO_COOKIES,
			url: new URL('http://localhost/')
		} as never)
	).json();
	state.page.url = new URL(`http://localhost/despachos/${id}`);
	const body = withoutComments(renderPage({ ...fetched, capturedAt: 1793020440 }));
	expect(body).toMatch(/<button[^>]*disabled[^>]*>[^]*?Cobrar o devolver[^]*?Sin conexión\./);
});

const OFFLINE_ITEMS = ['Programar despacho/recogida', 'Cobrar o devolver'];

test('the phone’s copy keeps what the role was allowed, and the load hands it to the page', async () => {
	const id = await newOrder({ status: 'DELIVERED' });
	const order = await getOrderDetail(db, id, DRIVER);
	const allows = getDespachosAllows(order!, DRIVER);
	const day = { today: getTodaysDate(), date: getTodaysDate(), rows: [] };
	const stored = {
		date: getTodaysDate(),
		capturedAt: 1793020440,
		day,
		details: { [id]: order },
		allows: { [id]: allows }
	};
	vi.stubGlobal('localStorage', { getItem: () => JSON.stringify(stored) });
	const offline = async () => {
		throw new Error('offline');
	};
	const data = await load({
		fetch: offline,
		params: { id: String(id) },
		url: new URL('http://localhost/')
	} as never);
	vi.unstubAllGlobals();
	expect(data).toMatchObject({ allows, capturedAt: 1793020440 });
});

test('without signal the items the role gets are greyed with «Sin conexión.» and the others stay hidden', async () => {
	const id = await newOrder({ status: 'DELIVERED' });
	const order = await getOrderDetail(db, id, DRIVER);
	const allows = { ...getDespachosAllows(order!, DRIVER), payment: ROLE_REFUSED };
	const data = { order, incidents: null, allows, capturedAt: 1793020440 };
	state.page.url = new URL(`http://localhost/despachos/${id}`);
	const body = withoutComments(renderPage(data));
	for (const label of OFFLINE_ITEMS.slice(0, 1)) {
		expect(body).toMatch(new RegExp(`<button[^>]*disabled[^>]*>[^]*?${label}[^]*?Sin conexión\\.`));
	}
	expect(body).not.toContain('Cobrar o devolver');
});

test('a phone copy without the allows greys the payment items instead of hiding them', async () => {
	const id = await newOrder({ status: 'DELIVERED' });
	const order = await getOrderDetail(db, id, DRIVER);
	const data = { order, incidents: null, allows: null, capturedAt: 1 };
	state.page.url = new URL(`http://localhost/despachos/${id}`);
	const body = withoutComments(renderPage(data));
	for (const label of OFFLINE_ITEMS) {
		expect(body).toMatch(new RegExp(`<button[^>]*disabled[^>]*>[^]*?${label}[^]*?Sin conexión\\.`));
	}
});

const CLIENT_FIELDS = { client_name: 'Luz Marina Restrepo', client_phone: '310 442 8890' };

async function extensionOf(parent: number): Promise<number> {
	const lines = orderInput.order_items;
	const result = await createExtension(
		db,
		{
			...orderInput,
			...CLIENT_FIELDS,
			parent_order_id: String(parent),
			delivery_date: '2026-08-16',
			pickup_date: '2026-08-19',
			pickup_attributes: { method: 'COMPANY_PICKUP', time: '08:00', ...address },
			rental_days: 3,
			order_items: lines,
			discount_percent: 0,
			transport_cost: 0,
			deposit_amount: 0
		},
		SALES
	);
	if (!result.ok) {
		throw new Error(JSON.stringify(result.errors));
	}
	return result.id;
}

test('despachos: an extension and its parent link to each other within this screen', async () => {
	const parent = await newOrder({ status: 'DELIVERED' });
	const extension = await extensionOf(parent);
	const asParent = withoutComments(await detailAt(parent, '?q=mesa', SALES));
	expect(asParent).toContain('Extensiones');
	expect(asParent).toContain(`href="/despachos/${extension}${'?q=mesa'}"`);
	const asExtension = withoutComments(await detailAt(extension, '?q=mesa', SALES));
	expect(asExtension).toContain('Extensión del pedido');
	expect(asExtension).toContain(`href="/despachos/${parent}${'?q=mesa'}"`);
});

test('despachos: a trip time that is still a franja is highlighted, a typed one is not', async () => {
	const franja = withoutComments(await detailAt(await newOrder(), '', SALES));
	expect(franja).toMatch(/class="franja[^"]*"[^>]*>\s*[^<]*Por la tarde/);
	const typed = await newOrder({
		delivery_attributes: { method: 'COMPANY_DELIVERY', time: '10:30', ...address }
	});
	expect(withoutComments(await detailAt(typed, '', SALES))).not.toMatch(
		/class="franja[^"]*"[^>]*>\s*[^<]*10:30/
	);
});

test('despachos: a billed order names its cuenta in a notice, linked for each role that opens it', async () => {
	const id = await newOrder();
	const receivableId = await fixture.receivable([id]);
	const notice = `Cuenta de cobro Nº ${receivableId}`;
	const link = `href="/cuentas-de-cobro/${receivableId}?volver=`;
	const asStaff = withoutComments(await detailAt(id, '', SALES));
	expect(asStaff).toContain(link);
	expect(asStaff.match(new RegExp(notice, 'g'))?.length).toBeGreaterThanOrEqual(2);
	const asDriver = withoutComments(await detailAt(id, '', DRIVER));
	expect(asDriver).toContain(notice);
	expect(asDriver).not.toContain(link);
});

test('despachos: an order edited after it was picked shows «Modificado después de separado»', async () => {
	const id = await newOrder({ status: 'PICKED' });
	expect(withoutComments(await detailAt(id, '', SALES))).not.toContain('Modificado después');
	const [chairs] = orderInput.order_items as object[];
	const edit = { ...orderInput, ...CLIENT_FIELDS, id, order_items: [{ ...chairs, qty: 4 }] };
	const result = await updateOrder(db, edit as never, MANAGER);
	expect(result).toEqual({ ok: true, id });
	expect(withoutComments(await detailAt(id, '', SALES))).toContain(
		'⚠ Modificado después de separado'
	);
});

test('the «Marcar como» sheet is novalidate and its refusal is the banner, first in the form', async () => {
	const id = await newOrder({ status: 'CONFIRMED' });
	const body = withoutComments(
		await detailWith(id, {
			query: '',
			user: DRIVER,
			form: { advanceMessage: 'El pedido ya cambió de estado' }
		})
	);
	const advance = /<form[^>]*id="advance"[\s\S]*?<\/form>/.exec(body)?.[0] ?? '';
	expect(advance).toMatch(FORM_IS_NOVALIDATE);
	expect(advance).toMatch(BANNER_FIRST);
	expect(advance).toContain('El pedido ya cambió de estado');
});

test('«Marcar como separado» suggests a staging note, other moves a delivery one', async () => {
	const staging = withoutComments(
		await detailAt(await newOrder({ status: 'CONFIRMED' }), '', WAREHOUSE)
	);
	expect(staging).toContain('Ej. Está ya en el camión. Está marcado como Sandra');
	expect(staging).not.toContain('Cobré $20.000');
	const delivery = withoutComments(
		await detailAt(await newOrder({ status: 'OUT_FOR_DELIVERY' }), '', DRIVER)
	);
	expect(delivery).toContain('Ej. Recibió el celador. Cobré $20.000');
});

test.each([ADMIN, MANAGER, WAREHOUSE, DRIVER])(
	'«Corregir estado» is not in the menu, nor its sheet, for %#',
	async (user) => {
		const id = await newOrder({ status: 'DELIVERED' });
		const body = withoutComments(await detailAt(id, '', user));
		expect(body).not.toContain('Corregir estado');
		expect(body).not.toContain('id="correct-status"');
		expect(actions).not.toHaveProperty('corregir');
	}
);

test('the title is «Despacho #N» in the page and in the tab', async () => {
	const id = await newOrder();
	const html = withoutComments(await detailAt(id));
	expect(html).toMatch(new RegExp(`<h1[^>]*>\\s*Despacho #${id}\\s*</h1>`));
	const order = await getOrderDetail(db, id, DRIVER);
	const { head } = render(Page, {
		props: {
			data: { roles: DRIVER.roles, order, incidents: null, allows: null, capturedAt: null },
			form: null
		} as never
	});
	expect(head).toContain(`<title>Despacho #${id} · Banquetes Consuelo C</title>`);
});

test('Llamar and WhatsApp sit next to the client’s phone, and are absent without a number', async () => {
	const withPhone = await newOrder();
	const body = withoutComments(await detailAt(withPhone));
	expect(body).toMatch(/href="tel:\+573\d+"/);
	expect(body).toMatch(/href="https:\/\/wa\.me\/573\d+"/);
	const nobody = await fixture.contact({
		full_name: 'Sin teléfono',
		phone: '',
		whatsapp: 'sinfono'
	});
	const without = withoutComments(await detailAt(await newOrder({ client_id: nobody })));
	expect(without).not.toContain('tel:');
	expect(without).not.toContain('href="https://wa.me/57');
	expect(without).toContain('href="https://wa.me/sinfono"');
});

test('the blocks come in one order: client, Evento, trips, Productos, then Totales and the next step', async () => {
	const id = await newOrder({ status: 'CONFIRMED' });
	const html = withoutComments(await detailAt(id));
	const at = ['Luz Marina Restrepo', 'Evento', 'Entrega y recogida', 'Productos (', 'Totales'].map(
		(label) => html.indexOf(label)
	);
	expect(at.every((position) => 0 <= position)).toBe(true);
	expect(at).toEqual([...at].sort((first, second) => first - second));
});

test.each([ADMIN, MANAGER, SALES])(
	'«Ver en Pedidos» links to the order in Pedidos for %#',
	async (user) => {
		const id = await newOrder();
		const html = withoutComments(await detailAt(id, '', user));
		expect(html).toMatch(
			new RegExp(`<a[^>]*href="/pedidos/${id}\\?volver=[^"]*"[^>]*>(?:(?!</a>)[^])*Ver en Pedidos`)
		);
	}
);

test.each([DRIVER, WAREHOUSE])(
	'«Ver en Pedidos» is greyed, with its reason, for %#',
	async (user) => {
		const id = await newOrder();
		const html = withoutComments(await detailAt(id, '', user));
		expect(html).toMatch(/<button[^>]*disabled[^>]*>(?:(?!<\/button>)[^])*Ver en Pedidos/);
		expect(html).toContain('Solo el Administrador, el Gerente o un Vendedor ven Pedidos.');
	}
);

test('offline, «Ver en Pedidos» is greyed with «Sin conexión.»', async () => {
	const id = await newOrder();
	const order = await getOrderDetail(db, id, MANAGER);
	const html = withoutComments(
		renderPage({ order, incidents: null, allows: null, capturedAt: 1793020440 }, MANAGER.roles)
	);
	expect(html).toMatch(/<button[^>]*disabled[^>]*>(?:(?!<\/button>)[^])*Ver en Pedidos/);
});
