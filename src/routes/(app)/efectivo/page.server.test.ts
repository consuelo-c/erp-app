import { render } from 'svelte/server';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { Actor } from '#lib/server/actor.ts';
import { ADMIN, createFixture, MANAGER, WAREHOUSE } from '#lib/server/db/fixture.ts';
import {
	recordCount,
	recordHandover,
	type HandoverList,
	type HandoverPerson
} from '#lib/server/services/cash-handovers.ts';
import { useTestEnvironment } from '#lib/server/test-workers.ts';
import { PAGE_SIZE } from '#lib/server/query.ts';
import { withoutComments } from '#lib/test-html.ts';
import { load } from './+page.server';
import Page from './+page.svelte';

const TODAY = '2026-12-07';
const RANGE = 'desde=2026-12-01&hasta=2026-12-13';

let fixture: ReturnType<typeof createFixture>;
let driver: Actor;
let seller: Actor;
let otherDriver: Actor;
let receiver: Actor;

beforeEach(async () => {
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime(new Date(`${TODAY}T17:00:00Z`));
	fixture = createFixture();
	useTestEnvironment({ DB: fixture.db });
	driver = await fixture.employee({ roles: ['DRIVER'], full_name: 'Carlos Ospina' });
	otherDriver = await fixture.employee({ roles: ['DRIVER'], full_name: 'Diego Arango' });
	seller = await fixture.employee({ roles: ['SALES'], full_name: 'Ana Restrepo' });
	receiver = await fixture.employee({ roles: ['MANAGER'], full_name: 'Gloria Cárdenas' });
});

afterEach(() => {
	vi.useRealTimers();
});

async function collect(actor: Actor, amount: string): Promise<void> {
	const line = { product_id: await fixture.product(), qty: 1, unit_price: 5_000_000 };
	const orderId = await fixture.order({ status: 'OUT_FOR_DELIVERY', order_items: [line] });
	const payment = { concept: 'INSTALLMENT', payment_method: 'CASH', amount, movement_date: TODAY };
	expect(await fixture.paymentAs(orderId, actor, payment)).toMatchObject({ ok: true });
}

type Handing = { amount: string; date: string; to?: Actor; note?: string };

async function hand(giver: Actor, { amount, date, to = receiver, note }: Handing) {
	const input = {
		employee_id: String(giver.employeeId),
		receiver_employee_id: String(to.employeeId),
		amount,
		handover_date: date,
		note
	};
	expect(await recordHandover(fixture.db, input, MANAGER)).toMatchObject({ ok: true });
}

async function count(giver: Actor, counted: string): Promise<void> {
	const input = { employee_id: String(giver.employeeId), counted };
	expect(await recordCount(fixture.db, input, MANAGER)).toMatchObject({ ok: true });
}

function addOldEntrega(giver: Actor, amount: number, date: string): void {
	const attributes = JSON.stringify({ deposits: [{ order_id: 41, amount: 50_000 }] });
	fixture.database
		.prepare(
			`insert into cash_handovers (employee_id, amount, handover_date, note, attributes, created_by, created_at, updated_by, updated_at)
			values (?, ?, ?, 'Antigua', ?, 'system', 0, 'system', 0)`
		)
		.run(giver.employeeId!, amount, date, attributes);
}

type Data = HandoverList & { people: HandoverPerson[] };

async function listFor(user: Actor, search = RANGE): Promise<Data> {
	const url = new URL(`http://localhost/efectivo?${search}`);
	const cookies = { get: () => undefined, set: () => undefined, delete: () => undefined };
	return (await load({ locals: { user }, url, cookies } as never)) as Data;
}

async function idsFor(user: Actor, search = RANGE): Promise<string[]> {
	const data = await listFor(user, search);
	return data.handovers.map(
		(row) => `${row.giver}>${row.isCount ? 'Cuadre' : (row.receiver ?? 'Caja')}`
	);
}

async function seed(): Promise<void> {
	await collect(driver, '680.000');
	await collect(seller, '200.000');
	await hand(driver, { amount: '100.000', date: '2026-12-02', note: 'Primera' });
	await hand(otherDriver, { amount: '30.000', date: '2026-12-03', to: seller });
	await hand(seller, { amount: '50.000', date: '2026-12-04' });
	await count(driver, '580.000');
	addOldEntrega(otherDriver, 20_000, '2026-12-05');
}

test('a driver sees only the rows where they are De or A', async () => {
	await seed();
	expect(await idsFor(driver)).toEqual(['Carlos Ospina>Cuadre', 'Carlos Ospina>Gloria Cárdenas']);
});

test('a Sales rep sees the rows they gave or received, and no Persona filter applies', async () => {
	await seed();
	const asked = `${RANGE}&persona=${driver.employeeId}`;
	expect(await idsFor(seller, asked)).toEqual([
		'Ana Restrepo>Gloria Cárdenas',
		'Diego Arango>Ana Restrepo'
	]);
	expect((await listFor(seller)).people).toEqual([]);
});

test('the manager and admin see every row and filter by Persona', async () => {
	await seed();
	for (const user of [MANAGER, ADMIN]) {
		expect(await idsFor(user)).toHaveLength(5);
	}
	const data = await listFor(MANAGER, `${RANGE}&persona=${otherDriver.employeeId}`);
	expect(data.handovers.map((row) => row.giver)).toEqual(['Diego Arango', 'Diego Arango']);
	expect(data.people.map((person) => person.name)).toContain('Carlos Ospina');
});

test('a warehouse login is refused', async () => {
	await expect(listFor(WAREHOUSE)).rejects.toMatchObject({ status: 403 });
});

test('a cuadre shows its counted amount and its difference, or none when it predates the difference', async () => {
	await seed();
	const cuadre = (await listFor(MANAGER)).handovers.find((row) => row.isCount);
	expect(cuadre).toMatchObject({ giver: 'Carlos Ospina', amount: 580_000, difference: 0 });
	fixture.database
		.prepare(
			`update cash_handovers set attributes = json_remove(attributes, '$.difference')
			where 'COUNT' is json_extract(attributes, '$.kind')`
		)
		.run();
	const old = (await listFor(MANAGER)).handovers.find((row) => row.isCount);
	expect(old?.difference).toBeNull();
});

test('an old entrega carries its deposits and has no receiver, a new one has $0 of deposits', async () => {
	await seed();
	const rows = (await listFor(MANAGER)).handovers;
	expect(rows.find((row) => null === row.receiver && !row.isCount)).toMatchObject({
		amount: 20_000,
		depositsAmount: 50_000,
		orderIds: [41]
	});
	expect(rows.find((row) => 'Primera' === row.note)).toMatchObject({ depositsAmount: 0 });
});

test('the footer totals leave the cuadres out, and the deposits to return show for everyone', async () => {
	await seed();
	const data = await listFor(driver);
	expect(data.totals).toEqual({ amount: 100_000, depositsAmount: 0, total: 100_000 });
	expect((await listFor(MANAGER)).totals).toEqual({
		amount: 200_000,
		depositsAmount: 50_000,
		total: 250_000
	});
	expect(typeof data.depositsToReturn).toBe('number');
});

test('every column but ⓘ sorts, and the cuadre sorts last in Depósitos and Total', async () => {
	await seed();
	const order = async (column: string, direction: string) =>
		(await listFor(MANAGER, `${RANGE}&orden=${column}&dir=${direction}`)).handovers.map(
			(row) => `${row.giver}|${row.amount}`
		);
	expect(await order('amount', 'asc')).toEqual([
		'Diego Arango|20000',
		'Diego Arango|30000',
		'Ana Restrepo|50000',
		'Carlos Ospina|100000',
		'Carlos Ospina|580000'
	]);
	expect(await order('from', 'asc')).toHaveLength(5);
	expect((await order('from', 'asc'))[0]).toMatch(/^Ana/);
	expect((await order('from', 'desc'))[0]).toMatch(/^Diego/);
	const receivers = async (direction: string) =>
		(await listFor(MANAGER, `${RANGE}&orden=to&dir=${direction}`)).handovers.map((row) =>
			row.isCount ? 'Cuadre' : (row.receiver ?? 'Caja')
		);
	expect((await receivers('asc'))[0]).toBe('Ana Restrepo');
	expect((await receivers('desc'))[0]).toBe('Gloria Cárdenas');
	for (const column of ['deposits', 'total']) {
		for (const direction of ['asc', 'desc']) {
			const rows = (await listFor(MANAGER, `${RANGE}&orden=${column}&dir=${direction}`)).handovers;
			expect(rows.at(-1)?.isCount).toBe(true);
		}
	}
	const byDeposits = (await listFor(MANAGER, `${RANGE}&orden=deposits&dir=desc`)).handovers;
	expect(byDeposits[0]?.depositsAmount).toBe(50_000);
	const newest = (await listFor(MANAGER)).handovers.map((row) => row.handoverDate);
	expect(newest).toEqual([...newest].sort().reverse());
});

test('the listing pages at the shared page size', async () => {
	await collect(driver, '680.000');
	for (let index = 0; index < PAGE_SIZE + 1; index += 1) {
		await hand(driver, { amount: '1.000', date: '2026-12-02' });
	}
	const first = await listFor(MANAGER);
	expect(first.handovers).toHaveLength(PAGE_SIZE);
	expect(first.pageCount).toBe(2);
});

function html(data: unknown, search = ''): string {
	return withoutComments(render(Page, { props: { data } as never }).body + search);
}

test('the page reads De, A with «Caja» and the «Cuadre» badge, Monto, Depósitos and Total', async () => {
	await seed();
	const body = html(await listFor(MANAGER));
	expect(body).toContain('Depósitos por devolver');
	expect(body).toContain('Caja');
	expect(body).toContain('Cuadre');
	expect(body).toMatch(/Fecha[\s\S]*De[\s\S]*A[\s\S]*Monto[\s\S]*Depósitos[\s\S]*Total/);
	expect(body).toContain('Persona');
});

test('a driver gets no Persona filter on the page', async () => {
	await seed();
	expect(html(await listFor(driver))).not.toContain('Persona');
});

test('an empty period says so', async () => {
	expect(html(await listFor(MANAGER))).toContain('Ningún registro coincide con estos filtros.');
});
