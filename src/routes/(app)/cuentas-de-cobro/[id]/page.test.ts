import { render } from 'svelte/server';
import { withoutComments } from '#lib/test-html.ts';
import { beforeEach, expect, test, vi } from 'vitest';
import type { Actor } from '#lib/server/actor.ts';
import { ADMIN, createFixture, MANAGER, SALES } from '#lib/server/db/fixture.ts';
import { useTestEnvironment } from '#lib/server/test-workers.ts';
import { getTodaysDate } from '#lib/datetime.ts';
import {
	getReceivablePrintout,
	recordReceivablePayment
} from '#lib/server/services/receivables.ts';
import { load as loadEdit } from './editar/+page.server';
import { load } from './+page.server';
import Page from './+page.svelte';

const state = vi.hoisted(() => ({ page: { url: new URL('http://localhost/cuentas-de-cobro/1') } }));
vi.mock('$app/state', () => state);

let fixture: ReturnType<typeof createFixture>;
let orderId: number;

beforeEach(async () => {
	fixture = createFixture();
	useTestEnvironment({ DB: fixture.db });
	const product = await fixture.product({ rental_price: '50000' });
	orderId = await fixture.order({
		order_items: [{ product_id: product, qty: 2, unit_price: 50_000 }],
		transport_cost: 0,
		deposit_amount: 0
	});
});

async function detailOf(id: number, user: Actor = SALES) {
	const event = {
		locals: { user },
		params: { id: String(id) },
		url: state.page.url
	};
	const data = await load(event as never);
	return { data, body: withoutComments(render(Page, { props: { data } as never }).body) };
}

function menuOf(body: string): string {
	return /<ul class="action-menu__list[^"]*"[\s\S]*?<\/ul>/.exec(body)?.[0] ?? '';
}

test('«Registrar pago» is in the «…» while there is a balance, never a button by «Pagos»', async () => {
	const id = await fixture.receivable([orderId]);
	const { body } = await detailOf(id);
	expect(menuOf(body)).toMatch(
		new RegExp(`<a[^>]*href="/pagos\\?cuenta=${id}"[^>]*>[\\s\\S]*?Registrar pago`)
	);
	expect(body.match(new RegExp(`href="/pagos\\?cuenta=${id}"`, 'g'))).toHaveLength(1);
	const payment = {
		id: String(id),
		payment_method: 'CASH',
		amount: '100.000',
		movement_date: getTodaysDate()
	};
	expect(await recordReceivablePayment(fixture.db, payment, SALES)).toMatchObject({ ok: true });
	expect((await detailOf(id)).body).not.toContain(`/pagos?cuenta=${id}`);
});

test('each payment links to its movement in Caja for every Caja reader, with no «Imprimir recibo»', async () => {
	const paymentId = await fixture.payment(orderId, { concept: 'INSTALLMENT', amount: '40.000' });
	const id = await fixture.receivable([orderId]);
	for (const user of [ADMIN, MANAGER, SALES]) {
		const { data, body } = await detailOf(id, user);
		expect(data).toMatchObject({ readsCashBook: true });
		expect(body).toMatch(
			new RegExp(`<a[^>]*href="/caja/${paymentId}\\?[^"]*"[^>]*>[\\s\\S]*?Pago`)
		);
		expect(body).not.toContain('Imprimir recibo');
		expect(body).not.toContain('/caja/comprobante');
	}
	const { data } = await detailOf(id);
	const props = { data: { ...data, readsCashBook: false } };
	const plain = withoutComments(render(Page, { props } as never).body);
	expect(plain).not.toContain(`/caja/${paymentId}`);
	expect(plain).toContain('$40.000');
});

test('a paid cuenta greys «Registrar pago» with its reason, still in the «…»', async () => {
	const id = await fixture.receivable([orderId]);
	const payment = {
		id: String(id),
		payment_method: 'CASH',
		amount: '100.000',
		movement_date: getTodaysDate()
	};
	await recordReceivablePayment(fixture.db, payment, SALES);
	const menu = menuOf((await detailOf(id)).body);
	expect(menu).toMatch(
		/<button[^>]*disabled[^>]*>[\s\S]*?Registrar pago[\s\S]*?<small[^>]*>Esta cuenta de cobro ya está pagada\.<\/small>/
	);
});

test('the «Pago registrado» notice states the whole payment, plus «Tienes $X por entregar» for a Sales rep’s cash', async () => {
	const id = await fixture.receivable([orderId]);
	const sales = await fixture.employee({ roles: ['SALES'] });
	const payment = {
		id: String(id),
		payment_method: 'CASH',
		amount: '100.000',
		movement_date: getTodaysDate()
	};
	const saved = await recordReceivablePayment(fixture.db, payment, sales);
	if (!saved.ok) {
		throw new Error(saved.message);
	}
	state.page.url = new URL(`http://localhost/cuentas-de-cobro/${id}?pago=${saved.id}`);
	const { body } = await detailOf(id, sales);
	expect(body).toMatch(/Pago registrado: \$100\.000 en efectivo · Recibo de caja # \d+\./);
	expect(body).toMatch(
		/<a href="\/efectivo\/mi-efectivo">\s*Tienes \$100\.000 por entregar\s*<\/a>/
	);
	const manager = await detailOf(id, MANAGER);
	expect(manager.body).toContain('Pago registrado');
	expect(manager.body).not.toContain('por entregar');
});

test("the cuenta's page shows the client's address, the one its printout shows", async () => {
	const clientId = await fixture.contact({ address_1: 'Calle 52 #47-42', address_2: 'Apto 301' });
	const order = await fixture.order({ client_id: clientId });
	const id = await fixture.receivable([order]);
	const { body } = await detailOf(id);
	expect(body).toContain('Calle 52 #47-42, Apto 301');
	const printout = await getReceivablePrintout(fixture.db, id, SALES);
	expect(printout?.client.address).toBe('Calle 52 #47-42, Apto 301');
});

test('the page shows «Fecha del servicio» with «Fecha de emisión» under it', async () => {
	const clientId = await fixture.contact();
	const early = await fixture.order({ client_id: clientId, event_date: '2026-10-10' });
	const late = await fixture.order({ client_id: clientId, event_date: '2026-10-20' });
	const id = await fixture.receivable([early, late]);
	const { body } = await detailOf(id);
	expect(body).toMatch(
		/Fecha del servicio<\/span><span>[^<]*20 oct 2026[\s\S]*Fecha de emisión<\/span><span>/
	);
});

test('the page says until when the cuenta can change, then since when it is in accounting', async () => {
	vi.useFakeTimers({ toFake: ['Date'] });
	try {
		const id = await fixture.receivable([await fixture.order({ event_date: '2026-12-20' })]);
		vi.setSystemTime(new Date('2027-01-10T15:00:00Z'));
		const open = (await detailOf(id)).body;
		expect(open).toContain('Se puede cambiar hasta el');
		expect(open).toContain('/editar"');
		vi.setSystemTime(new Date('2027-01-11T15:00:00Z'));
		const frozen = (await detailOf(id)).body;
		expect(frozen).toMatch(/En contabilidad desde el[\s\S]*?11[\s\S]*?ya no se\s+puede editar/);
		expect(frozen).not.toContain('Se puede cambiar hasta');
		expect(frozen).not.toContain(`/cuentas-de-cobro/${id}/editar`);
		expect(menuOf(frozen)).toMatch(
			/<button[^>]*disabled[^>]*>[\s\S]*?Editar[\s\S]*?En contabilidad desde el[\s\S]*?11/
		);
		expect(frozen).toContain(`/pagos?cuenta=${id}`);
	} finally {
		vi.useRealTimers();
	}
});

test("a frozen cuenta's edit URL redirects to its detail", async () => {
	vi.useFakeTimers({ toFake: ['Date'] });
	try {
		const frozenOrder = await fixture.order({ event_date: '2026-12-20' });
		const id = await fixture.receivable([frozenOrder]);
		const event = (user: Actor) => ({
			locals: { user },
			params: { id: String(id) }
		});
		expect(await loadEdit(event(ADMIN) as never)).toMatchObject({
			receivable: { checkedOrderIds: [frozenOrder] }
		});
		vi.setSystemTime(new Date('2027-03-01T15:00:00Z'));
		const caught = await Promise.resolve(loadEdit(event(ADMIN) as never)).catch(
			(error: unknown) => error
		);
		expect(caught).toMatchObject({
			status: 303,
			location: `/cuentas-de-cobro/${id}?aviso=contabilidad`
		});
	} finally {
		vi.useRealTimers();
	}
});

test('the redirect notice from /editar says since when the cuenta is in accounting', async () => {
	vi.useFakeTimers({ toFake: ['Date'] });
	try {
		const id = await fixture.receivable([await fixture.order({ event_date: '2026-12-20' })]);
		vi.setSystemTime(new Date('2027-01-11T15:00:00Z'));
		state.page.url = new URL(`http://localhost/cuentas-de-cobro/${id}?aviso=contabilidad`);
		const { body } = await detailOf(id);
		expect(body).toMatch(/role="alert"[\s\S]*?En contabilidad desde el[\s\S]*?11/);
		state.page.url = new URL(`http://localhost/cuentas-de-cobro/${id}`);
		expect((await detailOf(id)).body).not.toContain('role="alert"');
	} finally {
		state.page.url = new URL('http://localhost/cuentas-de-cobro/1');
		vi.useRealTimers();
	}
});

test('Saldo is emphasized and Pagado is secondary', async () => {
	const id = await fixture.receivable([orderId]);
	const { body } = await detailOf(id);
	expect(body).toMatch(/detail-list__row--strong[^>]*>\s*<span>Saldo<\/span>/);
	expect(body).toMatch(/[^"]*secondary[^>]*>\s*<span>Pagado<\/span>/);
});

test("the cuenta's «⋯» menu offers «Descargar PDF»", async () => {
	const id = await fixture.receivable([orderId]);
	expect(menuOf((await detailOf(id)).body)).toContain('Descargar PDF');
});
