import { readFileSync } from 'node:fs';
import { compile } from 'svelte/compiler';
import { render } from 'svelte/server';
import { beforeAll, expect, test, vi } from 'vitest';
import { createFixture, SALES } from '$lib/server/db/fixture';
import {
	getOrderPrintout,
	type OrderPrintout as Printout,
	type OrderStatus
} from '$lib/server/services/orders';
import { addNote } from '$lib/server/services/notes';
import type { MoneyRow } from '$lib/server/services/order-money';
import DispatchPrintoutPage from '../despachos/[id]/impresion/+page@.svelte';
import OrderPrintout from './OrderPrintout.svelte';

// The dispatch printout's back link keeps the detail's query.
const state = vi.hoisted(() => ({
	page: { url: new URL('http://localhost/despachos/1/impresion') }
}));
vi.mock('$app/state', () => state);

const address = { address_1: 'Calle 10 # 43-12, El Poblado', address_2: null };

let fixture: ReturnType<typeof createFixture>;
let LUZ_MARINA: number;
let TIFFANY: number;
let printout: Printout;

type Movements = { deposits?: number[]; installments?: number[] };

/** A movement's concept, and its refund's for a negative amount. */
type MovementKind = { concept: string; refundConcept: string };
const DEPOSIT: MovementKind = { concept: 'SECURITY_DEPOSIT', refundConcept: 'DEPOSIT_REFUND' };
const INSTALLMENT: MovementKind = { concept: 'INSTALLMENT', refundConcept: 'INSTALLMENT_REFUND' };

/** A movement on order `orderId` through its payment entry, its refund when `amount` is negative. */
async function pay(orderId: number, { concept, refundConcept }: MovementKind, amount: number) {
	await fixture.payment(orderId, {
		concept: amount > 0 ? concept : refundConcept,
		amount: String(Math.abs(amount))
	});
}

/**
 * An order in `status` (CONFIRMED unless given) agreeing `depositAmount`, with these deposit and installment movements (a
 * negative one is its refund), read as its sheet.
 */
async function printoutWith(
	depositAmount: number,
	{ deposits = [], installments = [] }: Movements = {},
	status: OrderStatus = 'CONFIRMED'
): Promise<Printout> {
	const id = await fixture.order({
		client_id: LUZ_MARINA,
		event_date: '2026-08-15',
		delivery_date: '2026-08-14',
		pickup_date: '2026-08-16',
		rental_days: 2,
		delivery_attributes: { method: 'COMPANY_DELIVERY', time: '14:00', ...address },
		pickup_attributes: { method: 'COMPANY_PICKUP', time: '09:00', ...address },
		order_items: [{ product_id: TIFFANY, qty: 10, unit_price: 2500 }],
		deposit_amount: depositAmount,
		status
	});
	for (const amount of deposits) {
		await pay(id, DEPOSIT, amount);
	}
	for (const amount of installments) {
		await pay(id, INSTALLMENT, amount);
	}
	const read = await getOrderPrintout(fixture.db, String(id), SALES);
	if (null === read) {
		throw new Error('No printout');
	}
	return read;
}

// One real order's sheet; each case swaps only the client's frozen phone and username.
beforeAll(async () => {
	fixture = createFixture();
	LUZ_MARINA = await fixture.contact({ full_name: 'Luz Marina Restrepo', phone: '310 442 8890' });
	TIFFANY = await fixture.product({
		name: 'Silla Tiffany dorada',
		rental_price: '2500',
		total_quantity: '500'
	});
	printout = await printoutWith(0);
});

function sheetOf(read: Printout): string {
	const props = { printout: read, backHref: '/pedidos/1' };
	return render(OrderPrintout, { props }).body;
}

/** The statement's rows as the sheet prints them, from «Total» down, `strong` marking a strong one. */
function printedRows(body: string): string[] {
	const closing = body.slice(body.lastIndexOf('<span>Transporte</span>'));
	return [
		...closing.matchAll(
			/<div class="print-row( print-row--strong)?[^"]*"><span>([^<]*)<\/span><span>([^<]*)<\/span>/g
		)
	].map(([, strong, label, amount]) => `${label} ${amount}${strong ? ' (strong)' : ''}`);
}

test('the statement prints under «Transporte», in its order, the deposit as two rows', async () => {
	const body = sheetOf(await printoutWith(50000, { deposits: [20000], installments: [10000] }));
	expect(printedRows(body)).toEqual([
		'Total $50.000 (strong)',
		'Pagado $10.000',
		'Saldo $40.000 (strong)',
		'Depósito acordado $50.000',
		'Depósito recibido $20.000'
	]);
	expect(body).not.toContain('de $50.000');
});

test('«Depósito recibido» is net of «Devolución de depósito»; $0 agreed still prints', async () => {
	expect(printedRows(sheetOf(await printoutWith(50000, { deposits: [50000, -30000] })))).toContain(
		'Depósito recibido $20.000'
	);
	expect(printedRows(sheetOf(printout))).toEqual([
		'Total $50.000 (strong)',
		'Pagado $0',
		'Saldo $50.000 (strong)',
		'Depósito acordado $0',
		'Depósito recibido $0'
	]);
});

test('a CANCELLED order reads «A favor del cliente», installments plus the deposit held, never «Saldo»', async () => {
	const body = sheetOf(
		await printoutWith(30000, { deposits: [30000], installments: [20000] }, 'CANCELLED')
	);
	expect(printedRows(body)).toEqual([
		'Total $50.000 (strong)',
		'Pagado $20.000',
		'A favor del cliente $50.000 (strong)',
		'Depósito acordado $30.000',
		'Depósito recibido $30.000'
	]);
	expect(body).not.toContain('Saldo');
});

test('a billed order prints its own Pagado and Saldo and «Cuenta de cobro Nº N», with no amount', async () => {
	const read = await printoutWith(0, { installments: [20000] });
	const receivableId = await fixture.receivable([read.order.id]);
	const billed = await getOrderPrintout(fixture.db, String(read.order.id), SALES);
	const body = sheetOf(billed as Printout);
	expect(printedRows(body)).toEqual([
		'Total $50.000 (strong)',
		'Pagado $20.000',
		'Saldo $30.000 (strong)',
		`Cuenta de cobro Nº ${receivableId} `,
		'Depósito acordado $0',
		'Depósito recibido $0'
	]);
	expect(body).not.toContain('Saldo pendiente');
});

function sheet(phone: string | null, whatsapp: string | null): string {
	const order = { ...printout.order, client: { ...printout.order.client, phone, whatsapp } };
	const props = { printout: { ...printout, order }, backHref: '/pedidos/1' };
	return render(OrderPrintout, { props }).body;
}

test('with a phone it prints «Teléfono», even when there is also a username', () => {
	const body = sheet('573104428890', 'mayc47');
	expect(body).toContain('<span>Teléfono</span><span>310 442 8890</span>');
	expect(body).not.toContain('@mayc47');
});

test('with only a username it prints «WhatsApp @mayc47»', () => {
	const body = sheet(null, 'mayc47');
	expect(body).toContain('<span>WhatsApp</span><span>@mayc47</span>');
	expect(body).not.toContain('Teléfono');
});

test('with neither it prints «Teléfono» blank, to be written in by hand', () => {
	expect(sheet(null, null)).toContain('<span>Teléfono</span><span></span>');
});

test('the toolbar offers «Volver» and «Imprimir», and the sheet prints unturned', () => {
	const { head, body } = render(OrderPrintout, { props: { printout, backHref: '/pedidos/1' } });
	expect(body).toMatch(/Volver al pedido[\s\S]*Imprimir/);
	expect(body).not.toContain('Vertical');
	expect(head).not.toContain('page-orientation');
});

test('the dates print as «Entrega aproximada» and «Recogida tentativa»; «Productos» counts lines', () => {
	const body = sheet('573104428890', null);
	expect(body).toContain('Entrega aproximada');
	expect(body).toContain('Recogida tentativa');
	expect(body).toContain('<span>Productos</span><span>1</span>');
	expect(body).toContain('1 de 1');
});

test('the observaciones print above the signature, never the notas', async () => {
	const id = await fixture.order({
		client_id: LUZ_MARINA,
		order_items: [{ product_id: TIFFANY, qty: 10, unit_price: 2500 }],
		observations: 'Incluye montaje y desmontaje',
		note: 'Cliente difícil'
	});
	await addNote(fixture.db, { subject: 'ORDER', id, text: 'Pidió descuento' }, SALES);
	const read = await getOrderPrintout(fixture.db, String(id), SALES);
	expect(read?.order).not.toHaveProperty('notes');
	const body = sheetOf(read!);
	expect(body).toMatch(
		/Observaciones para el cliente[\s\S]*Incluye montaje y desmontaje[\s\S]*Recibí/
	);
	expect(body).not.toContain('Cliente difícil');
	expect(body).not.toContain('Pidió descuento');
	expect(sheetOf(printout)).not.toContain('Observaciones');
});

test('the sheet is titled «Remisión #NN», not «Pedido #NN»', () => {
	const body = sheetOf(printout);
	expect(body).toContain(`Remisión #${printout.order.id}`);
	expect(body).not.toContain(`Pedido #${printout.order.id}`);
});

test('the sheets print on a portrait letter page with no margin', () => {
	const { head } = render(OrderPrintout, { props: { printout, backHref: '/pedidos/1' } });
	expect(head).toMatch(/@page\s*\{\s*size:\s*letter;\s*margin:\s*0;?\s*\}/);
});

test('the dispatch sheets print on a portrait letter page with no margin', () => {
	const { head } = render(DispatchPrintoutPage, { props: { data: { printout } } as never });
	expect(head).toMatch(/@page\s*\{\s*size:\s*letter;\s*margin:\s*0;?\s*\}/);
});

test("the order and dispatch headers read the company's address and bare WhatsApp, no phone", () => {
	const dispatch = render(DispatchPrintoutPage, { props: { data: { printout } } as never }).body;
	for (const body of [sheetOf(printout), dispatch]) {
		expect(body).toContain(
			'<div class="print-small">Calle 38a #79-18, Medellín, Colombia · 300 611 3392</div>'
		);
		expect(body).not.toContain('604 411 44 29');
	}
});

/** The printout's sheet with `count` lines, each a copy of the order's line under its own name. */
function sheetWithLines(count: number, nameOf = (index: number) => `Producto ${index + 1}`) {
	const [line] = printout.order.items;
	const items = Array.from({ length: count }, (_, index) => ({
		...line,
		product_id: index + 1,
		name: nameOf(index)
	}));
	const props = { printout: { ...printout, order: { ...printout.order, items } }, backHref: '/' };
	return render(OrderPrintout, { props }).body;
}

test('a 15-line order, like #4107, prints on one sheet, «1 de 1», with its closing', () => {
	const body = sheetWithLines(15);
	expect(body.split('<article')).toHaveLength(2);
	expect(body).toContain('1 de 1');
	expect(body).toContain('Recibí');
	expect(body).toContain('<span>Total</span>');
	// 9 lines by the signature, 6 over the statement's 5 rows.
	expect(body).toMatch(/Producto 9<[\s\S]*<\/table>[\s\S]*Producto 10</);
	expect(body).not.toMatch(/Producto 9<[\s\S]*Producto 10<[\s\S]*<\/table>[\s\S]*<table/);
});

test('a 19-line order prints on one sheet: 13 lines by the signature, 6 over the totals; #1075’s 20 take two', () => {
	const body = sheetWithLines(19);
	expect(body.split('<article')).toHaveLength(2);
	expect(body).toContain('1 de 1');
	expect(body).toMatch(/Producto 13<[\s\S]*<\/table>[\s\S]*Recibí[\s\S]*Producto 14</);
	expect(body).toMatch(/Producto 19<[\s\S]*<\/table>[\s\S]*<span>Total<\/span>/);
	expect(sheetWithLines(20)).toContain('1 de 2');
});

test('a statement with every optional row still fits the last sheet: the totals column keeps its lines', () => {
	const { rows } = printout.order.money;
	const longest: MoneyRow[] = [
		...rows.slice(0, 2),
		{ kind: 'owedToClient', label: 'A favor del cliente', amount: 0, isStrong: true },
		{ kind: 'receivable', label: 'Cuenta de cobro Nº 1', amount: null, isStrong: false },
		{ kind: 'damageCharged', label: 'Cobrado por novedades', amount: 0, isStrong: false },
		...rows.slice(-2)
	];
	const [line] = printout.order.items;
	const sheetOfLines = (count: number) => {
		const items = Array.from({ length: count }, (_, index) => ({
			...line,
			product_id: index + 1,
			name: `Producto ${index + 1}`
		}));
		const money = { ...printout.order.money, rows: longest };
		const order = { ...printout.order, items, money };
		return render(OrderPrintout, { props: { printout: { ...printout, order }, backHref: '/' } })
			.body;
	};
	// 13 lines by the signature, 4 over the 11 rows of the totals.
	const fitting = sheetOfLines(17);
	expect(fitting.split('<article')).toHaveLength(2);
	expect(fitting).toMatch(/Producto 17<[\s\S]*<\/table>[\s\S]*Cobrado por novedades/);
	expect(sheetOfLines(18).split('<article')).toHaveLength(3);
});

test('the lines print alphabetically, accents aside and numbers by their value', () => {
	const names = [
		'Vasos Roqueros',
		'Copas de Jerez',
		'Mantel 150cm',
		'Árbol de luces',
		'Mantel 90cm'
	];
	const body = sheetWithLines(names.length, (index) => names[index]);
	const printed = [...body.matchAll(/print-table__name svelte-\w+">([^<]*)</g)].map(
		([, name]) => name
	);
	expect(printed).toEqual([
		'Árbol de luces',
		'Copas de Jerez',
		'Mantel 90cm',
		'Mantel 150cm',
		'Vasos Roqueros'
	]);
});

test('a long product name prints whole in a cell that cuts it with an ellipsis, never wrapping', () => {
	const name = 'Mantel rectangular de lino bordado a mano color marfil para mesa de 2,40 m';
	const body = sheetWithLines(1, () => name);
	expect(body).toMatch(new RegExp(`<td class="print-table__name svelte-\\w+">${name}</td>`));
	const source = readFileSync('src/routes/(app)/pedidos/HalfLetterPrintout.svelte', 'utf8');
	const { css } = compile(source, { filename: 'HalfLetterPrintout.svelte' });
	const rule = css?.code.match(/\.print-table__name\.svelte-\w+\s*\{([^}]*)\}/)?.[1];
	for (const declaration of [
		'white-space: nowrap;',
		'overflow: hidden;',
		'text-overflow: ellipsis;'
	]) {
		expect(rule).toContain(declaration);
	}
});
