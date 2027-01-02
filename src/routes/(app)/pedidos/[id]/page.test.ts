import { isRedirect } from '@sveltejs/kit';
import { BANNER_FIRST, FORM_IS_NOVALIDATE, withoutComments } from '#lib/test-html.ts';
import { render } from 'svelte/server';
import { beforeEach, expect, onTestFinished, test, vi } from 'vitest';
import type { Actor } from '#lib/server/actor.ts';
import { ADMIN, createFixture, MANAGER, SALES } from '#lib/server/db/fixture.ts';
import { useTestEnvironment } from '#lib/server/test-workers.ts';
import { getContact, updateContact } from '#lib/server/services/contacts.ts';
import { saveIncident } from '#lib/server/services/incidents.ts';
import {
	cancelOrder,
	correctOrderStatus,
	createExtension,
	getOrderDetail,
	getOrderTimeline,
	updateOrder
} from '#lib/server/services/orders.ts';
import OrderTimeline from '../OrderTimeline.svelte';
import {
	actions as quoteEditActions,
	load as loadQuoteEdit
} from '../../cotizaciones/[id]/editar/+page.server';
import QuoteEditPage from '../../cotizaciones/[id]/editar/+page.svelte';
import QuoteHistoryPage from '../../cotizaciones/[id]/historial/+page.svelte';
import { load as loadNewQuote } from '../../cotizaciones/nueva/+page.server';
import NewQuotePage from '../../cotizaciones/nueva/+page.svelte';
import {
	actions as convertActions,
	load as loadConversion
} from '../../cotizaciones/[id]/convertir/+page.server';
import ConversionPage from '../../cotizaciones/[id]/convertir/+page.svelte';
import { actions as editActions, load as loadEdit } from './editar/+page.server';
import EditPage from './editar/+page.svelte';
import { actions as extensionActions, load as loadExtension } from './extension/+page.server';
import ExtensionPage from './extension/+page.svelte';
import { actions as detailActions, load } from './+page.server';
import Page from './+page.svelte';

const state = vi.hoisted(() => ({ page: { url: new URL('http://localhost/pedidos/1') } }));
vi.mock('$app/state', () => state);

const address = { address_1: 'Calle 10 # 43-12, El Poblado', address_2: null };

const GREEN = 'Pedido guardado con éxito';
const BLUE =
	'El transporte, el depósito y el total son lo que se le cobra al cliente, no pagos recibidos. Registra con «Cobrar o devolver» el pago del pedido y el depósito de garantía.';
const BLUE_WITHOUT_DEPOSIT =
	'El transporte y el total son lo que se le cobra al cliente, no pagos recibidos. Registra el pago con «Cobrar o devolver».';

let db: D1Database;
let fixture: ReturnType<typeof createFixture>;
let LUZ_MARINA: number;
let orderInput: Record<string, unknown>;

beforeEach(async () => {
	fixture = createFixture();
	useTestEnvironment({ DB: fixture.db });
	({ db } = fixture);
	LUZ_MARINA = await fixture.contact({ full_name: 'Luz Marina Restrepo', phone: '310 442 8890' });
	const product = await fixture.product({ name: 'Silla Tiffany dorada', rental_price: '2500' });
	orderInput = {
		client_id: LUZ_MARINA,
		client_name: 'Luz Marina Restrepo',
		client_phone: '310 442 8890',
		event_date: '2026-08-15',
		delivery_date: '2026-08-14',
		pickup_date: '2026-08-16',
		rental_days: 2,
		delivery_attributes: { method: 'COMPANY_DELIVERY', time: '14:00', ...address },
		pickup_attributes: { method: 'COMPANY_PICKUP', time: '08:00', ...address },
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

async function detailAt(id: number, query = '', user: Actor = SALES): Promise<string> {
	return detailWith(id, { query, user, form: null });
}

async function detailWith(
	id: number,
	{ query, user, form }: { query: string; user: Actor; form: object | null }
): Promise<string> {
	state.page.url = new URL(`http://localhost/pedidos/${id}${query}`);
	const event = {
		locals: { user },
		params: { id: String(id) },
		url: state.page.url
	};
	const data = await load(event as never);
	return render(Page, { props: { data: { roles: user.roles, ...data }, form } as never }).body;
}

function positions(html: string, labels: string[]): number[] {
	let from = 0;
	return labels.map((label) => {
		const at = html.indexOf(label, from);
		from = 0 <= at ? at : from;
		return at;
	});
}

async function headAt(id: number): Promise<string> {
	state.page.url = new URL(`http://localhost/pedidos/${id}`);
	const event = { locals: { user: SALES }, params: { id: String(id) }, url: state.page.url };
	const data = await load(event as never);
	return render(Page, { props: { data: { roles: SALES.roles, ...data }, form: null } as never })
		.head;
}

async function locationAfter(post: () => unknown): Promise<string> {
	try {
		await post();
	} catch (thrown) {
		if (isRedirect(thrown)) {
			return thrown.location;
		}
		throw thrown;
	}
	throw new Error('The action did not redirect');
}

function postOf(order: object, url = 'http://localhost/'): object {
	const formData = new FormData();
	formData.set('order', JSON.stringify(order));
	formData.set('force', '1');
	const request = new Request(url, { method: 'POST', body: formData });
	return { locals: { user: SALES }, request, url: new URL(url) };
}

test('a new order’s detail shows the green notice and under it the blue one', async () => {
	const body = await detailAt(await newOrder(), '?guardado=nuevo');
	expect(body.indexOf(GREEN)).toBeGreaterThan(-1);
	expect(body.indexOf(BLUE)).toBeGreaterThan(body.indexOf(GREEN));
});

test('one collapsed «Faltan N productos» banner lists each shortage, and leaves once stock is out', async () => {
	const scarce = await fixture.product({ name: 'Mesa escasa', total_quantity: '4' });
	const short = await fixture.product({ name: 'Copa corta', total_quantity: '9' });
	const id = await newOrder({
		order_items: [
			{ product_id: scarce, qty: 10, unit_price: 2500 },
			{ product_id: short, qty: 10, unit_price: 2500 }
		]
	});
	const body = withoutComments(await detailAt(id, ''));
	expect(body).toMatch(/<details[^>]*>\s*<summary[^>]*>Faltan 7 productos para estas fechas/);
	expect(body.match(/<details/g)).toHaveLength(1);
	expect(body).toMatch(/<li>Faltan 6 Mesa escasa<\/li>/);
	expect(body).toMatch(/<li>Faltan 1 Copa corta<\/li>/);
	await fixture.advanceTo(id, 'OUT_FOR_DELIVERY');
	expect(await detailAt(id, '')).not.toContain('Faltan');
});

test('the banner says «producto» for a shortage of one', async () => {
	const short = await fixture.product({ name: 'Copa corta', total_quantity: '9' });
	const id = await newOrder({ order_items: [{ product_id: short, qty: 10, unit_price: 2500 }] });
	expect(await detailAt(id, '')).toContain('Faltan 1 producto para estas fechas');
});

test('the detail’s blocks come in the shared order, with the client’s name as a heading', async () => {
	const id = await newOrder({ status: 'DELIVERED' });
	const html = withoutComments(await detailAt(id, ''));
	const at = positions(html, [
		'Luz Marina Restrepo',
		'Evento',
		'Entrega y recogida',
		'Productos (',
		'Totales',
		'Pagos',
		'Notas internas',
		'Siguiente paso'
	]);
	expect(at.every((position) => 0 <= position)).toBe(true);
	expect(at).toEqual([...at].sort((first, second) => first - second));
	expect(html).toMatch(/<h2 class="section-title client-name[^"]*">Luz Marina Restrepo<\/h2>/);
});

test('the detail’s one DOM carries both columns, the side one holding Totales', async () => {
	const html = withoutComments(await detailAt(await newOrder(), ''));
	expect(html).toMatch(/<aside class="order-detail__side">[\s\S]*Totales[\s\S]*<\/aside>/);
	expect(html.match(/Totales/g)).toHaveLength(1);
});

test('an empty historial says what will show up in it', () => {
	const body = render(OrderTimeline, {
		props: { orderId: 1, entries: [], backHref: '/pedidos' }
	}).body;
	expect(body).toContain(
		'Aquí aparecerán los cambios de estado, pagos, novedades y notas de este pedido.'
	);
});

test('the title is «Pedido #N» in the page and in the tab', async () => {
	const id = await newOrder();
	const html = withoutComments(await detailAt(id, ''));
	expect(html).toMatch(new RegExp(`<h1[^>]*>\\s*Pedido #${id}\\s*</h1>`));
	expect(await headAt(id)).toContain(`<title>Pedido #${id} · Banquetes Consuelo C</title>`);
});

test('with an agreed deposit of $0 the blue notice leaves the deposit out', async () => {
	const body = await detailAt(await newOrder({ deposit_amount: 0 }), '?guardado=nuevo');
	expect(body).toContain(BLUE_WITHOUT_DEPOSIT);
	expect(body).not.toContain(BLUE);
});

test('the saved-payment notice names amount, method, receipt and Saldo, plus «Tienes $X por entregar» for a Sales rep’s cash', async () => {
	const id = await newOrder();
	const sales = await fixture.employee({ roles: ['SALES'] });
	const manager = await fixture.employee({ roles: ['MANAGER'] });
	const cash = await savedAs(id, sales, { concept: 'INSTALLMENT', amount: '100.000' });
	const body = await detailAt(id, `?pago=${cash}`, sales);
	expect(body).toMatch(
		/Pago registrado: \$100\.000 en efectivo · Recibo de caja # \d+\. Saldo \$[\d.]+\./
	);
	expect(body).toMatch(
		/<a href="\/efectivo\/mi-efectivo">\s*Tienes \$100\.000 por entregar\s*<\/a>/
	);
	const transfer = await savedAs(id, sales, {
		concept: 'INSTALLMENT',
		amount: '30.000',
		payment_method: 'TRANSFER'
	});
	const byTransfer = await detailAt(id, `?pago=${transfer}`, sales);
	expect(byTransfer).toContain('por transferencia');
	expect(byTransfer).not.toContain('por entregar');
	const office = await savedAs(id, manager, { concept: 'INSTALLMENT', amount: '20.000' });
	const asManager = await detailAt(id, `?pago=${office}`, manager);
	expect(asManager).toContain('Pago registrado');
	expect(asManager).not.toContain('por entregar');
});

test('a saved edit shows only the green notice; a later visit or a payment, neither', async () => {
	const id = await newOrder();
	const edited = await detailAt(id, '?guardado');
	expect(edited).toContain(GREEN);
	expect(edited).not.toContain('no pagos recibidos');
	for (const query of ['', '?pago=1']) {
		const later = await detailAt(id, query);
		expect(later).not.toContain(GREEN);
		expect(later).not.toContain('no pagos recibidos');
	}
});

function moneyRows(rendered: string): string[] {
	const body = withoutComments(rendered);
	const totals = body.slice(
		body.indexOf('<span>Transporte</span>'),
		body.indexOf('</ul>', body.indexOf('<span>Transporte</span>'))
	);
	return [
		...totals.matchAll(
			/<li class="detail-list__row--(\w+)[^"]*"><span>(?:<a[^>]*>)?([^<]*)(?:<\/a>)?<\/span><span>([^<]*)<\/span>/g
		)
	].map(([, style, label, amount]) => `${label} ${amount}${'strong' === style ? ' (strong)' : ''}`);
}

test("«Totales» names the discount's percentage beside its pesos", async () => {
	const body = withoutComments(await detailAt(await newOrder({ discount_percent: 10 }), ''));
	expect(body).toContain('<span>Descuento (10 %)</span> <span>−$5.000</span>');
});

test('the pedido keeps Productos before Totales and Notas, and the next step last', async () => {
	const body = withoutComments(await detailAt(await newOrder(), ''));
	expect(body.indexOf('Productos (')).toBeLessThan(body.indexOf('Totales'));
	expect(body.indexOf('Totales')).toBeLessThan(body.indexOf('Notas internas'));
	expect(body.indexOf('Notas internas')).toBeLessThan(body.indexOf('Siguiente paso'));
});

test('«Productos» lists the lines by name, each «Nombre × cantidad» with the prices not bold', async () => {
	const mantel = await fixture.product({ name: 'mantel blanco', rental_price: '8000' });
	const arbol = await fixture.product({ name: 'Árbol de luces', rental_price: '30000' });
	const [chairs] = orderInput.order_items as object[];
	const lines = [
		chairs,
		{ product_id: mantel, qty: 4, unit_price: 8000 },
		{ product_id: arbol, qty: 1, unit_price: 25000 }
	];
	const body = withoutComments(await detailAt(await newOrder({ order_items: lines }), ''));
	expect(
		[
			...body.matchAll(
				/<li class="detail-list__row--plain[^"]*"><span[^>]*>\s*([^<]+?) <b>× (\d+)<\/b>/g
			)
		].map(([, name, qty]) => `${name} × ${qty}`)
	).toEqual(['Árbol de luces × 1', 'mantel blanco × 4', 'Silla Tiffany dorada × 10']);
	expect(body).toMatch(
		/Árbol de luces <b>× 1<\/b>\s*<span class="meta[^"]*">Lista \$30\.000 · Cobrado \$25\.000<\/span>/
	);
});

test('«Totales» lists the statement’s rows under «Transporte», in its order', async () => {
	const id = await newOrder();
	await fixture.payment(id, { concept: 'INSTALLMENT', amount: '100.000' });
	await fixture.payment(id, { concept: 'SECURITY_DEPOSIT', amount: '50.000' });
	expect(moneyRows(await detailAt(id, ''))).toEqual([
		'Total $230.000 (strong)',
		'Pagado $100.000',
		'Saldo $130.000 (strong)',
		'Depósito acordado $200.000 · recibido $50.000'
	]);
});

test('a billed order reads its own Pagado and Saldo and «Cuenta de cobro Nº N», linked, with no amount', async () => {
	const id = await newOrder();
	await fixture.payment(id, { concept: 'INSTALLMENT', amount: '100.000' });
	const receivableId = await fixture.receivable([id]);
	const body = await detailAt(id, '');
	expect(moneyRows(body)).toEqual([
		'Total $230.000 (strong)',
		'Pagado $100.000',
		'Saldo $130.000 (strong)',
		`Cuenta de cobro Nº ${receivableId} `,
		'Depósito acordado $200.000 · recibido $0'
	]);
	expect(body).toContain(`href="/cuentas-de-cobro/${receivableId}?volver=`);
	expect(body).not.toContain('Saldo pendiente en cuenta de cobro');
	expect(body).not.toContain('Pagado · cuenta de cobro');
});

test('a cancelled order reads «A favor del cliente», Pagado plus the deposit received, never «Saldo»', async () => {
	const id = await newOrder({ status: 'CANCELLED' });
	await fixture.payment(id, { concept: 'INSTALLMENT', amount: '100.000' });
	await fixture.payment(id, { concept: 'SECURITY_DEPOSIT', amount: '50.000' });
	const body = await detailAt(id, '');
	expect(moneyRows(body)).toEqual([
		'Total $230.000 (strong)',
		'Pagado $100.000',
		'A favor del cliente $150.000 (strong)',
		'Depósito acordado $200.000 · recibido $50.000'
	]);
	expect(body).not.toContain('Saldo');
});

test('«Novedades» reads «Depósito recibido» and Saldo from the statement, on a billed order too', async () => {
	const id = await newOrder({ status: 'DELIVERED' });
	await fixture.payment(id, { concept: 'SECURITY_DEPOSIT', amount: '50.000' });
	await fixture.payment(id, { concept: 'INSTALLMENT', amount: '5.000' });
	const receivableId = await fixture.receivable([id]);
	const [{ product_id }] = orderInput.order_items as { product_id: number }[];
	const items = [{ product_id, qty: 1, outcome: 'LOST' }];
	const incident = { order_id: id, incident_description: 'Se perdió una silla', items };
	expect(await saveIncident(db, incident, MANAGER)).toMatchObject({ ok: true });
	const body = await detailAt(id, '');
	expect(body).toMatch(/Depósito recibido \$50\.000 ·\s*Saldo \$225\.000/);
	expect(body).not.toContain(`cuenta de cobro Nº ${receivableId}:`);
});

test('«Convertir en pedido» › «Guardar pedido» lands on the new order with `guardado=nuevo`', async () => {
	const quote = await newQuote();
	const post = {
		...postOf(orderInput, `http://localhost/cotizaciones/${quote}/convertir`),
		params: { id: String(quote) }
	};
	const location = await locationAfter(() => convertActions.default(post as never));
	expect(location).toMatch(/^\/pedidos\/\d+\?guardado=nuevo$/);
});

test('«Extender pedido» lands on the extension with `guardado=nuevo`', async () => {
	const parent = await newOrder({ status: 'DELIVERED' });
	const post = {
		...postOf({ ...orderInput, pickup_date: '2026-08-20' }),
		params: { id: String(parent) }
	};
	const location = await locationAfter(() => extensionActions.default(post as never));
	expect(location).toMatch(/^\/pedidos\/\d+\?guardado=nuevo$/);
	expect(location).not.toBe(`/pedidos/${parent}?guardado=nuevo`);
});

test('saving an edit lands on the order with `guardado` alone', async () => {
	const id = await newOrder();
	const post = { ...postOf(orderInput), params: { id: String(id) } };
	const location = await locationAfter(() => editActions.default(post as never));
	expect(location).toBe(`/pedidos/${id}?guardado`);
});

test('a completed pedido offers «Editar» to Gerente, whose edit opens and saves, and not to Ventas', async () => {
	const id = await newOrder({ status: 'COMPLETED' });
	const editHref = `href="/pedidos/${id}/editar"`;
	expect(menuOf(withoutComments(await detailAt(id, '', MANAGER)))).toContain(editHref);
	expect(withoutComments(await detailAt(id, '', SALES))).not.toContain(editHref);
	const editEvent = (user: Actor) => ({
		locals: { user },
		params: { id: String(id) }
	});
	expect(await locationAfter(() => loadEdit(editEvent(SALES) as never))).toBe(`/pedidos/${id}`);
	expect(await loadEdit(editEvent(MANAGER) as never)).toMatchObject({ order: { id } });
	const post = { ...postOf(orderInput), params: { id: String(id) }, locals: { user: MANAGER } };
	expect(await locationAfter(() => editActions.default(post as never))).toBe(
		`/pedidos/${id}?guardado`
	);
});

const BANNED_WARNING = '⚠ Cliente vetado. Puedes continuar igual.';

async function banClient() {
	const current = await getContact(db, LUZ_MARINA, MANAGER);
	if (null === current) {
		throw new Error('Luz Marina not found');
	}
	const typed = {
		phone: current.phone,
		whatsapp: current.whatsapp,
		full_name: current.fullName,
		document_id: current.documentId,
		email: current.email,
		address_1: current.address1,
		address_2: current.address2,
		bank_account: current.bankAccount,
		notes: current.notes
	};
	const posted = Object.entries(typed).map(([key, value]) => [key, value ?? '']);
	const form = { id: LUZ_MARINA, ...Object.fromEntries(posted), labels: ['BANNED'] };
	expect(await updateContact(db, form, MANAGER)).toMatchObject({ ok: true });
}

type Route = { page: unknown; load: unknown };

async function rendered({ page, load }: Route, params: object, url = 'http://localhost/') {
	const event = {
		locals: { user: SALES },
		params,
		url: new URL(url)
	};
	const data = await (load as (event: never) => Promise<unknown>)(event as never);
	return render(page as never, { props: { data, form: null } as never }).body;
}

function quoteInput() {
	return {
		client_id: LUZ_MARINA,
		client_name: 'Luz Marina Restrepo',
		event_date: '2030-06-15',
		valid_until: '2099-12-31',
		rental_days: 2,
		quote_items: orderInput.order_items,
		discount_percent: 0,
		transport_cost: 180000,
		transported_by: 'COMPANY'
	};
}

function newQuote(): Promise<number> {
	return fixture.quote(quoteInput());
}

test('a Vetado client warns under «Cliente» when the order loads, and the edit still saves', async () => {
	const id = await newOrder();
	expect(await rendered({ page: EditPage, load: loadEdit }, { id: String(id) })).not.toContain(
		BANNED_WARNING
	);
	await banClient();
	expect(await rendered({ page: EditPage, load: loadEdit }, { id: String(id) })).toContain(
		BANNED_WARNING
	);
	const post = { ...postOf(orderInput), params: { id: String(id) } };
	expect(await locationAfter(() => editActions.default(post as never))).toBe(
		`/pedidos/${id}?guardado`
	);
});

test('a Vetado client warns under «Cliente» when a quote loads, edited or converted, and it saves', async () => {
	const quote = await newQuote();
	await banClient();
	const edit = await rendered({ page: QuoteEditPage, load: loadQuoteEdit }, { id: String(quote) });
	expect(edit).toContain(BANNED_WARNING);
	const url = `http://localhost/cotizaciones/${quote}/convertir`;
	expect(
		await rendered({ page: ConversionPage, load: loadConversion }, { id: String(quote) }, url)
	).toContain(BANNED_WARNING);
	const formData = new FormData();
	formData.set('quote', JSON.stringify(quoteInput()));
	const request = new Request('http://localhost/', { method: 'POST', body: formData });
	const post = { locals: { user: SALES }, request };
	const saved = () => quoteEditActions.default({ ...post, params: { id: String(quote) } } as never);
	expect(await locationAfter(saved)).toBe(`/cotizaciones/${quote}?guardado`);
});

function postToDetail(action: 'agregarNota' | 'cambiarNota', id: number, fields: object) {
	const body = new URLSearchParams(fields as Record<string, string>);
	const event = {
		locals: { user: SALES },
		params: { id: String(id) },
		request: new Request('http://localhost', { method: 'POST', body })
	};
	return detailActions[action](event as never);
}

test('«Notas internas» is the last section, empty until a nota is added, also on a cancelled order', async () => {
	const id = await newOrder({ status: 'CANCELLED' });
	const empty = withoutComments(await detailAt(id, ''));
	expect(empty).toContain('Notas internas (0)');
	expect(empty).toContain('Sin notas. Solo las ve el equipo.');
	expect(empty).toContain('Agregar nota');
	expect(await postToDetail('agregarNota', id, { text: 'Llamó a aplazar' })).toEqual({
		noteAdded: true
	});
	const html = withoutComments(await detailAt(id, ''));
	expect(html).toContain('Notas internas (1)');
	expect(html).toContain('Llamó a aplazar');
	expect(html).toMatch(/sales · [^<]*·\s*<button[^>]*>\s*Cambiar/);
	expect(html.lastIndexOf('section-title')).toBe(
		html.indexOf('Notas internas') - 'section-title">'.length
	);
});

test("a blank nota is the dialog's message; only its author is offered «Cambiar»", async () => {
	const id = await newOrder();
	expect(await postToDetail('agregarNota', id, { text: ' ' })).toMatchObject({
		status: 400,
		data: { addNoteMessage: 'Escribe la nota' }
	});
	await postToDetail('agregarNota', id, { text: 'Faltan copas' });
	const [note] = (await getOrderDetail(db, id, MANAGER))?.notes ?? [];
	expect(note.canChange).toBe(false);
	expect(
		await postToDetail('cambiarNota', id, { note_id: String(note.id), text: 'Faltan 12 copas' })
	).toEqual({
		noteChanged: true
	});
});

test('the observaciones show after «Evento», in their box, apart from the notas', async () => {
	const id = await newOrder({ observations: 'Incluye montaje' });
	const html = withoutComments(await detailAt(id, ''));
	const box = html.indexOf('Observaciones para el cliente');
	expect(box).toBeGreaterThan(html.indexOf('Fecha del evento'));
	expect(html.slice(box)).toMatch(
		/Incluye montaje[^]*Las ve el cliente en su enlace y en la impresión[^]*Productos/
	);
	expect(await detailAt(await newOrder(), '')).not.toContain('Observaciones para el cliente');
});

test('a quote’s order form carries its observaciones and offers «Nota»; the edit form offers none', async () => {
	const quote = await fixture.quote({ ...quoteInput(), observations: 'Incluye montaje' });
	const url = `http://localhost/cotizaciones/${quote}/convertir`;
	const conversion = await rendered(
		{ page: ConversionPage, load: loadConversion },
		{ id: String(quote) },
		url
	);
	expect(conversion).toMatch(/id="observations"[^>]*>Incluye montaje<\/textarea>/);
	expect(conversion).toContain('Nota (opcional)');
	const id = await newOrder({ observations: 'Incluye montaje' });
	const edit = await rendered({ page: EditPage, load: loadEdit }, { id: String(id) });
	expect(edit).toMatch(/id="observations"[^>]*>Incluye montaje<\/textarea>/);
	expect(edit).not.toContain('Nota (opcional)');
});

test('«Extender pedido» starts without the original’s observaciones, and offers «Nota»', async () => {
	const parent = await newOrder({ status: 'DELIVERED', observations: 'Incluye montaje' });
	const extension = await rendered(
		{ page: ExtensionPage, load: loadExtension },
		{ id: String(parent) }
	);
	expect(extension).toMatch(/id="observations"[^>]*><\/textarea>/);
	expect(extension).toContain('Nota (opcional)');
});

test('«Duplicar» carries the observaciones and offers «Nota»; «Cotizar de nuevo» carries none', async () => {
	const quote = await fixture.quote({ ...quoteInput(), observations: 'Incluye montaje' });
	const duplicate = await rendered(
		{ page: NewQuotePage, load: loadNewQuote },
		{},
		`http://localhost/cotizaciones/nueva?desde=${quote}`
	);
	expect(duplicate).toMatch(/id="observations"[^>]*>Incluye montaje<\/textarea>/);
	expect(duplicate).toContain('Nota (opcional)');
	const order = await newOrder({ observations: 'Incluye montaje' });
	const requote = await rendered(
		{ page: NewQuotePage, load: loadNewQuote },
		{},
		`http://localhost/cotizaciones/nueva?pedido=${order}`
	);
	expect(requote).toMatch(/id="observations"[^>]*><\/textarea>/);
	const edit = await rendered({ page: QuoteEditPage, load: loadQuoteEdit }, { id: String(quote) });
	expect(edit).toMatch(/id="observations"[^>]*>Incluye montaje<\/textarea>/);
	expect(edit).not.toContain('Nota (opcional)');
});

test('the quote form requires «Fecha del evento», new and edited', async () => {
	const fresh = await rendered({ page: NewQuotePage, load: loadNewQuote }, {});
	const edit = await rendered(
		{ page: QuoteEditPage, load: loadQuoteEdit },
		{ id: String(await newQuote()) }
	);
	for (const form of [fresh, edit]) {
		expect(form).toMatch(/>Fecha del evento<\/label>/);
		expect(form).toMatch(/<input[^>]*id="event-date"[^>]*required/);
	}
});

function menuOf(body: string): string {
	return /<ul class="action-menu__list[^"]*"[\s\S]*?<\/ul>/.exec(body)?.[0] ?? '';
}

test('«Cobrar o devolver» is a plain button in the next step while money is due, never in the «…»', async () => {
	const id = await newOrder();
	const body = withoutComments(await detailAt(id, ''));
	const href = `/pagos\\?pedido=${id}&amp;volver=%2Fpedidos%2F${id}`;
	expect(menuOf(body)).not.toContain('Cobrar o devolver');
	expect(body).toMatch(
		new RegExp(`Siguiente paso[\\s\\S]*?<a[^>]*href="${href}"[^>]*>[\\s\\S]*?Cobrar o devolver`)
	);
	expect(body.match(new RegExp(`href="${href}"`, 'g'))).toHaveLength(1);
	expect(body).toMatch(/btn--outlined[^>]*>Cobrar o devolver|Cobrar o devolver/);
	expect(body).not.toContain('Convertir en pedido');
});

test('«Cobrar o devolver» shows for a deposit due back, and hides once nothing is due', async () => {
	const paid = await newOrder({ deposit_amount: 0 });
	await fixture.payment(paid, { concept: 'INSTALLMENT', amount: '230.000' });
	expect(await detailAt(paid, '')).not.toContain('Cobrar o devolver');
	expect(await detailAt(paid, '')).not.toContain('Siguiente paso');
	const held = await newOrder({ deposit_amount: 50000 });
	await fixture.payment(held, { concept: 'INSTALLMENT', amount: '230.000' });
	await fixture.payment(held, { concept: 'SECURITY_DEPOSIT', amount: '50.000' });
	expect(await detailAt(held, '')).toContain('Cobrar o devolver');
});

test('the help text no longer sends the rep to the «…» menu', async () => {
	const body = await detailAt(await newOrder(), '?guardado=nuevo');
	expect(body).not.toContain('en el menú');
});

test('a cancelled pedido greys each item its state blocks, with the reason, and keeps the rest', async () => {
	const id = await newOrder({ status: 'CANCELLED' });
	const menu = menuOf(withoutComments(await detailAt(id, '')));
	const reasonOf = (label: string) =>
		new RegExp(
			`<button[^>]*disabled[^>]*>[\\s\\S]*?${label}[\\s\\S]*?<small[^>]*>([^<]*)</small>`
		).exec(menu)?.[1];
	expect(reasonOf('Editar')).toBe('Un pedido cancelado no se puede editar.');
	expect(reasonOf('Crear extensión')).toBe('Solo un pedido entregado se puede extender.');
	expect(reasonOf('Emitir cuenta de cobro')).toBe(
		'Un pedido cancelado no va en una cuenta de cobro.'
	);
	expect(reasonOf('Cancelar pedido')).toBe('El pedido ya está cancelado.');
	expect(reasonOf('Ver en Despachos')).toBe('El pedido se canceló antes de salir.');
	expect(menu).toMatch(/<a[^>]*href="\/pedidos\/\d+\/historial"/);
	expect(menu).toContain('Copiar enlace del cliente');
	expect(menu).not.toMatch(/<button[^>]*disabled[^>]*>[\s\S]*?Copiar enlace/);
});

test('a completed pedido greys «Editar» for Ventas with the late-edit reason', async () => {
	const id = await newOrder({ status: 'COMPLETED' });
	const menu = menuOf(withoutComments(await detailAt(id, '', SALES)));
	expect(menu).toMatch(/Un pedido en recogida o completado solo lo editan Gerente o Admin\./);
});

test('each payment links to its movement in Caja for every Caja reader, with no «Imprimir recibo»', async () => {
	const id = await newOrder();
	const paymentId = await fixture.payment(id, { concept: 'INSTALLMENT', amount: '100.000' });
	for (const user of [ADMIN, MANAGER, SALES]) {
		const body = withoutComments(await detailAt(id, '', user));
		expect(body).toMatch(
			new RegExp(`<a[^>]*href="/caja/${paymentId}\\?[^"]*"[^>]*>[\\s\\S]*?Pago`)
		);
		expect(body).not.toContain('Imprimir recibo');
		expect(body).not.toContain('/caja/comprobante');
	}
});

test("a reader who doesn't open Caja reads each payment as plain text", async () => {
	const id = await newOrder();
	const paymentId = await fixture.payment(id, { concept: 'INSTALLMENT', amount: '100.000' });
	state.page.url = new URL(`http://localhost/pedidos/${id}`);
	const event = {
		locals: { user: SALES },
		params: { id: String(id) },
		url: new URL('http://localhost/')
	};
	const data = await load(event as never);
	expect(data).toMatchObject({ readsCashBook: true });
	const props = { data: { roles: SALES.roles, ...data, readsCashBook: false }, form: null };
	const body = withoutComments(render(Page, { props } as never).body);
	expect(body).not.toContain(`/caja/${paymentId}`);
	expect(body).toContain('$100.000');
});

test('the detail reads Cobrar and Devolver depósito, and hides each at $0', async () => {
	const id = await newOrder();
	await fixture.payment(id, { concept: 'INSTALLMENT', amount: '100.000' });
	await fixture.payment(id, { concept: 'SECURITY_DEPOSIT', amount: '50.000' });
	const body = await detailAt(id, '');
	expect(body).toMatch(
		/money-line--collect[^>]*>Cobrar <b>\$280\.000<\/b> · saldo \$130\.000 \+ depósito \$150\.000</
	);
	expect(body).toMatch(/money-line--return[^>]*>Devolver depósito <b>\$50\.000<\/b>/);
	await fixture.payment(id, { concept: 'INSTALLMENT', amount: '130.000' });
	await fixture.payment(id, { concept: 'SECURITY_DEPOSIT', amount: '150.000' });
	expect(await detailAt(id, '')).not.toContain('money-line--collect');
});

test('a billed order reads «Entregar cuenta de cobro», its pending deposit and the one to return', async () => {
	const id = await newOrder();
	await fixture.payment(id, { concept: 'SECURITY_DEPOSIT', amount: '50.000' });
	await fixture.receivable([id]);
	const body = await detailAt(id, '');
	expect(body).toContain('money-line--receivable');
	expect(body).toMatch(/money-line--collect[^>]*>Cobrar <b>\$150\.000<\/b>/);
	expect(body).toMatch(/money-line--return[^>]*>Devolver depósito <b>\$50\.000<\/b>/);
});

test('the old payment entries are gone: one «Cobrar o devolver» stands for the three', async () => {
	const menu = menuOf(withoutComments(await detailAt(await newOrder({ status: 'DELIVERED' }), '')));
	for (const label of ['Registrar pago', 'Registrar lo cobrado', 'Registrar devolución']) {
		expect(menu).not.toContain(label);
	}
	expect(menu).not.toMatch(/href="\/pedidos\/\d+\/(pago|cobrado|devolucion)"/);
	const early = menuOf(
		withoutComments(await detailAt(await newOrder({ status: 'CONFIRMED' }), ''))
	);
	expect(early).not.toContain('Cobrar o devolver');
});

test('«Cobrar o devolver» stays on a billed order while its deposit is pending, and goes when nothing is due', async () => {
	const id = await newOrder();
	await fixture.receivable([id]);
	expect(await detailAt(id, '')).toContain(`/pagos?pedido=${id}`);
	const free = await newOrder({ deposit_amount: 0 });
	await fixture.receivable([free]);
	expect(await detailAt(free, '')).not.toContain('Cobrar o devolver');
});

test.each([SALES, MANAGER])(
	'the «…» menu opens with Imprimir and Historial and ends with «Cancelar pedido», for %#',
	async (user) => {
		const menu = menuOf(withoutComments(await detailAt(await newOrder(), '', user)));
		const labels = [
			'Imprimir',
			'Historial',
			'Copiar enlace del cliente',
			'Ver en Despachos',
			'Editar',
			'Crear extensión',
			'Cotizar de nuevo',
			'Emitir cuenta de cobro',
			'Agregar nota',
			'Cancelar pedido'
		];
		const at = labels.map((label) => menu.indexOf(label));
		expect(at.every((position) => 0 <= position)).toBe(true);
		expect(at).toEqual([...at].sort((first, second) => first - second));
		expect(menu).not.toContain('Duplicar');
		expect(menu).toMatch(/printer[\s\S]*?Imprimir/);
		expect(menu).toMatch(/repeat[\s\S]*?Cotizar de nuevo/);
		expect(menu).not.toContain('Cobrar o devolver');
	}
);

async function extensionOf(parent: number): Promise<number> {
	const lines = orderInput.order_items;
	const result = await createExtension(
		db,
		{
			...orderInput,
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

test('pedidos: an extension and its parent link to each other within this screen', async () => {
	const parent = await newOrder({ status: 'DELIVERED' });
	const extension = await extensionOf(parent);
	const asParent = withoutComments(await detailAt(parent, '', SALES));
	expect(asParent).toContain('Extensiones');
	expect(asParent).toContain(`href="/pedidos/${extension}${''}"`);
	const asExtension = withoutComments(await detailAt(extension, '', SALES));
	expect(asExtension).toContain('Extensión del pedido');
	expect(asExtension).toContain(`href="/pedidos/${parent}${''}"`);
});

test('the «Corregir estado» sheet warns of an extension that is not cancelled, whatever the target', async () => {
	const parent = await newOrder({ status: 'DELIVERED' });
	const warning = 'Corrige también la extensión si hace falta.';
	const sheetOf = (body: string) => /<form[^>]*id="correct-status"[\s\S]*?<\/form>/.exec(body)?.[0];
	expect(sheetOf(withoutComments(await detailAt(parent, '', ADMIN)))).not.toContain(warning);
	await extensionOf(parent);
	expect(sheetOf(withoutComments(await detailAt(parent, '', ADMIN)))).toContain(warning);
});

test('pedidos: a trip time that is still a franja is highlighted, a typed one is not', async () => {
	const franja = withoutComments(await detailAt(await newOrder(), '', SALES));
	expect(franja).toMatch(/class="franja[^"]*"[^>]*>\s*[^<]*Por la mañana/);
	const typed = await newOrder({
		delivery_attributes: { method: 'COMPANY_DELIVERY', time: '10:30', ...address }
	});
	expect(withoutComments(await detailAt(typed, '', SALES))).not.toMatch(
		/class="franja[^"]*"[^>]*>\s*[^<]*10:30/
	);
});

test('pedidos: a billed order says where its payments go, linked for each role that opens the cuenta', async () => {
	const id = await newOrder();
	const receivableId = await fixture.receivable([id]);
	const notice = `Los pagos de este pedido se registran en la cuenta de cobro Nº ${receivableId}`;
	const link = `href="/cuentas-de-cobro/${receivableId}?volver=`;
	const asStaff = withoutComments(await detailAt(id, '', SALES));
	expect(asStaff).toContain(link);
	expect(asStaff).toContain(notice);
});

test("pedidos: «Registrar pago en la cuenta de cobro» opens the cuenta's payment form, for the receivables policy", async () => {
	const id = await newOrder();
	const receivableId = await fixture.receivable([id]);
	const label = 'Registrar pago en la cuenta de cobro';
	const asStaff = menuOf(withoutComments(await detailAt(id, '', SALES)));
	expect(asStaff).toContain(label);
	expect(asStaff).toContain(`href="/pagos?cuenta=${receivableId}&amp;volver=`);
	const unbilled = await newOrder();
	expect(menuOf(withoutComments(await detailAt(unbilled, '', SALES)))).not.toContain(label);
});

test('pedidos: an order edited after it was picked shows «Modificado después de separado»', async () => {
	const id = await newOrder({ status: 'PICKED' });
	expect(withoutComments(await detailAt(id, '', SALES))).not.toContain('Modificado después');
	const [chairs] = orderInput.order_items as object[];
	const edit = { ...orderInput, id, order_items: [{ ...chairs, qty: 4 }] };
	const result = await updateOrder(db, edit as never, MANAGER);
	expect(result).toEqual({ ok: true, id });
	expect(withoutComments(await detailAt(id, '', SALES))).toContain(
		'⚠ Modificado después de separado'
	);
});

test('the «Cancelar pedido» sheet is novalidate, banner first, «Motivo» outlined', async () => {
	const id = await newOrder({ status: 'CONFIRMED' });
	const body = withoutComments(
		await detailWith(id, { query: '', user: SALES, form: { cancelMessage: 'Escribe el motivo' } })
	);
	const cancel = /<form[^>]*id="cancel"[\s\S]*?<\/form>/.exec(body)?.[0] ?? '';
	expect(cancel).toMatch(FORM_IS_NOVALIDATE);
	expect(cancel).toMatch(BANNER_FIRST);
	expect(cancel).toMatch(/<textarea[^>]*id="cancel-reason"[^>]*aria-invalid="true"/);
	expect(cancel).toContain('Escribe el motivo</p>');
});

async function orderOnCuentaFrozenAt(
	frozen: boolean,
	status = 'CONFIRMED'
): Promise<[number, number]> {
	vi.useFakeTimers({ toFake: ['Date'] });
	onTestFinished(() => {
		vi.useRealTimers();
	});
	vi.setSystemTime(new Date('2026-08-20T15:00:00Z'));
	const id = await newOrder({ status: 'CANCELLED' === status ? 'CONFIRMED' : status });
	const receivableId = await fixture.receivable([id]);
	if ('CANCELLED' === status) {
		await cancelOrder(db, { id, reason: 'El cliente desistió' }, SALES);
	}
	vi.setSystemTime(new Date(frozen ? '2026-09-11T05:00:00Z' : '2026-09-10T22:00:00Z'));
	return [id, receivableId];
}

const ASK_THE_ACCOUNTANT = (receivableId: number) =>
	`La cuenta de cobro Nº ${receivableId} ya está en contabilidad: avísele al contador`;

const sheetOf = (body: string, id: string) =>
	new RegExp(`<form[^>]*id="${id}"[\\s\\S]*?</form>`).exec(body)?.[0] ?? '';

test('the «Cancelar pedido» dialog of an order on a frozen cuenta warns to tell the accountant', async () => {
	const [id, receivableId] = await orderOnCuentaFrozenAt(true);
	const body = withoutComments(await detailAt(id, '', SALES));
	expect(body).toContain(ASK_THE_ACCOUNTANT(receivableId));
	expect(body).toContain('Cancelar pedido #');
	expect(body).toMatch(/<div class="accountant[^"]*"><div class="notice/);
});

test('no accountant warning for an order on no cuenta or on one not frozen yet', async () => {
	const alone = await newOrder();
	expect(withoutComments(await detailAt(alone, '', SALES))).not.toContain('avísele al contador');
	const [open] = await orderOnCuentaFrozenAt(false);
	expect(withoutComments(await detailAt(open, '', SALES))).not.toContain('avísele al contador');
});

test('«Corregir estado» of a cancelled order on a frozen cuenta warns, one of another status does not', async () => {
	const [id] = await orderOnCuentaFrozenAt(true, 'DELIVERED');
	const delivered = withoutComments(await detailAt(id, '', MANAGER));
	expect(sheetOf(delivered, 'correct-status')).not.toContain('avísele al contador');
	const [other, receivableId] = await orderOnCuentaFrozenAt(true, 'CANCELLED');
	const cancelled = withoutComments(await detailAt(other, '', MANAGER));
	expect(sheetOf(cancelled, 'correct-status')).toContain(ASK_THE_ACCOUNTANT(receivableId));
	expect(sheetOf(cancelled, 'correct-status')).toMatch(
		/<div class="accountant[^"]*"><div class="notice/
	);
});

test('a note thread is novalidate, banner first, «Nota» outlined', async () => {
	const id = await newOrder({ status: 'CONFIRMED' });
	const body = withoutComments(
		await detailWith(id, { query: '', user: SALES, form: { addNoteMessage: 'Escribe la nota' } })
	);
	const add = /<form[^>]*action="\?\/agregarNota"[\s\S]*?<\/form>/.exec(body)?.[0] ?? '';
	expect(add).toMatch(FORM_IS_NOVALIDATE);
	expect(add).toMatch(BANNER_FIRST);
	expect(add).toMatch(/<textarea[^>]*aria-invalid="true"/);
	expect(add).toContain('Escribe la nota</p>');
});

test('«Corregir estado» is in the «…» menu only for ADMIN and MANAGER, with its sheet', async () => {
	const id = await newOrder({ status: 'DELIVERED' });
	for (const user of [ADMIN, MANAGER]) {
		const body = withoutComments(await detailAt(id, '', user));
		expect(menuOf(body)).toContain('Corregir estado');
		const sheet = /<form[^>]*id="correct-status"[\s\S]*?<\/form>/.exec(body)?.[0] ?? '';
		expect(sheet).toMatch(FORM_IS_NOVALIDATE);
		expect(sheet).toContain('<option value="CONFIRMED">');
		expect(sheet).toContain('<option value="CANCELLED">');
		expect(sheet).not.toContain('<option value="DELIVERED">');
	}
	const body = withoutComments(await detailAt(id, '', SALES));
	expect(body).not.toContain('Corregir estado');
});

test('the «Corregir estado» action corrects, and refuses with the select outlined under the banner', async () => {
	const id = await newOrder({ status: 'DELIVERED' });
	const post = (user: Actor, fields: Record<string, string>) =>
		detailActions.corregir({
			locals: { user },
			params: { id: String(id) },
			request: new Request('http://localhost', {
				method: 'POST',
				body: new URLSearchParams(fields)
			})
		} as never);
	await expect(post(SALES, { status: 'PICKED' })).rejects.toMatchObject({ status: 403 });
	const refused = await post(MANAGER, { status: 'DELIVERED' });
	expect(refused).toMatchObject({ status: 400, data: { correctMessage: expect.any(String) } });
	expect(await post(MANAGER, { status: 'CANCELLED' })).toMatchObject({
		status: 400,
		data: { productsMessage: 'Escoge si los productos salieron de la bodega' }
	});
	const form = { correctMessage: 'Escoge el nuevo estado' };
	const body = withoutComments(await detailWith(id, { query: '', user: MANAGER, form }));
	const sheet = /<form[^>]*id="correct-status"[\s\S]*?<\/form>/.exec(body)?.[0] ?? '';
	expect(sheet).toMatch(BANNER_FIRST);
	expect(sheet).toMatch(/<select[^>]*id="correct-status-to"[^>]*aria-invalid="true"/);
	expect(await post(MANAGER, { status: 'PICKED', reason: 'Error' })).toEqual({ corrected: true });
	expect((await getOrderDetail(db, id, MANAGER))?.status).toBe('PICKED');
});

test('Historial reads «Estado corregido» with from, to and motivo', async () => {
	const id = await newOrder({ status: 'DELIVERED' });
	await correctOrderStatus(db, { id, status: 'CONFIRMED', reason: 'Error de la bodega' }, MANAGER);
	const entries = (await getOrderTimeline(db, id, MANAGER)) ?? [];
	const body = withoutComments(
		render(OrderTimeline, { props: { orderId: id, entries, backHref: '/pedidos' } }).body
	);
	expect(body).toContain('Estado corregido: de Entregado a Confirmado');
	expect(body).toContain('Error de la bodega');
});

function backLink(body: string): string | undefined {
	return body.match(/<a [^>]*href="([^"]*)"[^>]*aria-label="Volver"/)?.[1];
}

test('Volver goes back to the screen the pedido was opened from, filters included', async () => {
	const id = await newOrder();
	const origin = '/caja/7?mes=2026-10';
	const body = await detailAt(id, `?${new URLSearchParams({ volver: origin })}`);
	expect(backLink(body)?.replaceAll('&amp;', '&')).toBe(origin);
});

test.each(['', '?volver=//evil.example/x', '?volver=https://evil.example', '?volver='])(
	'Volver falls back to Pedidos when volver is missing or refused (%j)',
	async (query) => {
		expect(backLink(await detailAt(await newOrder(), query))).toBe('/pedidos');
	}
);

test('the links into other areas carry the current path and search as volver', async () => {
	const id = await newOrder();
	const body = await detailAt(id, '?q=mesa');
	const volver = encodeURIComponent(`/pedidos/${id}?q=mesa`);
	expect(body).toContain(`href="/despachos/${id}?volver=${volver}"`);
});

test('the sub-pages of a pedido opened from Caja carry volver: Editar, Extender and Cobrar o devolver', async () => {
	const id = await newOrder({ status: 'DELIVERED' });
	const origin = '/caja/7?mes=2026-10';
	const volver = new URLSearchParams({ volver: origin }).toString();
	const body = withoutComments(await detailAt(id, `?${volver}`));
	const menu = menuOf(body);
	expect(menu).toContain(`href="/pedidos/${id}/editar?${volver.replaceAll('&', '&amp;')}"`);
	expect(menu).toContain(`href="/pedidos/${id}/extension?${volver.replaceAll('&', '&amp;')}"`);
	const detail = `/pedidos/${id}?${volver}`;
	const payment = new URLSearchParams({ pedido: String(id), volver: detail }).toString();
	expect(body).toContain(`href="/pagos?${payment.replaceAll('&', '&amp;')}"`);
});

test('Volver and Cancelar of Editar and Extender return to the pedido with its origin', async () => {
	const id = await newOrder({ status: 'DELIVERED' });
	const volver = new URLSearchParams({ volver: '/caja/7' }).toString();
	const detail = `/pedidos/${id}?${volver}`;
	for (const route of [
		{ page: EditPage, load: loadEdit },
		{ page: ExtensionPage, load: loadExtension }
	]) {
		state.page.url = new URL(`http://localhost/pedidos/${id}/editar?${volver}`);
		const body = await rendered(route, { id: String(id) });
		expect(body).toContain(`href="${detail}"`);
		expect(body.split(`href="${detail}"`).length - 1).toBeGreaterThanOrEqual(2);
		state.page.url = new URL(`http://localhost/pedidos/${id}/editar`);
		expect(await rendered(route, { id: String(id) })).toContain(`href="/pedidos/${id}"`);
	}
});

test('Volver and Cancelar of a cotización’s Editar return to it with its origin', async () => {
	const quote = await newQuote();
	const volver = new URLSearchParams({ volver: '/pedidos/3' }).toString();
	state.page.url = new URL(`http://localhost/cotizaciones/${quote}/editar?${volver}`);
	const body = await rendered({ page: QuoteEditPage, load: loadQuoteEdit }, { id: String(quote) });
	expect(body.split(`href="/cotizaciones/${quote}?${volver}"`).length - 1).toBeGreaterThanOrEqual(
		2
	);
});

test('the pedido a cotización became links from its Historial with Historial as volver', () => {
	state.page.url = new URL('http://localhost/cotizaciones/5/historial');
	const entries = [
		{ id: 1, action: 'CONVERTED', orderId: 9, actorUsername: 'ana', createdAt: 1_760_000_000 }
	];
	const { body } = render(QuoteHistoryPage, {
		props: { data: { quoteId: 5, entries } } as never
	});
	expect(body).toContain(
		`href="/pedidos/9?volver=${encodeURIComponent('/cotizaciones/5/historial')}"`
	);
});
