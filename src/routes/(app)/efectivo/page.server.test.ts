import { isHttpError, isRedirect } from '@sveltejs/kit';
import { render } from 'svelte/server';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { Actor } from '$lib/server/actor';
import { ADMIN, createFixture, MANAGER } from '$lib/server/db/fixture';
import { DEPOSITS_CUTOVER } from '$lib/server/services/cash-handovers';
import { deactivateLogin } from '$lib/server/services/logins';
import { recordOrderPayment } from '$lib/server/services/orders';
import { load } from './+page.server';
import Page from './+page.svelte';
import { load as loadStatement } from './[persona]/+page.server';
import { actions as receiveActions } from './recibir/+page.server';
import { actions } from '../entrega-efectivo/registrar/+page.server';

let fixture: ReturnType<typeof createFixture>;
let db: D1Database;
let driver: Actor;
let receiver: Actor;

beforeEach(async () => {
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime(new Date(`${DEPOSITS_CUTOVER}T17:00:00Z`)); // noon in Bogotá
	fixture = createFixture();
	({ db } = fixture);
	driver = await fixture.employee({ roles: ['DRIVER'], full_name: 'Carlos Ospina' });
	receiver = await fixture.employee({ roles: ['MANAGER'], full_name: 'Gloria Cárdenas' });
});

afterEach(() => {
	vi.useRealTimers();
});

// `actor` collects `amount` in cash today on a new order on its way: a «Pago», or a deposit.
async function collect(actor: Actor, amount: string, concept = 'INSTALLMENT'): Promise<void> {
	const line = { product_id: await fixture.product(), qty: 1, unit_price: 5_000_000 };
	const orderId = await fixture.order({
		status: 'OUT_FOR_DELIVERY',
		order_items: [line],
		deposit_amount: 300000
	});
	const payment = {
		order_id: String(orderId),
		concept,
		payment_method: 'CASH',
		amount,
		movement_date: DEPOSITS_CUTOVER
	};
	const result = await recordOrderPayment(db, payment, actor);
	if (!result.ok) {
		throw new Error(JSON.stringify(result));
	}
}

// The status `persona`'s statement answers `user` with.
async function statementStatus(user: Actor, persona: number | null): Promise<number> {
	const event = {
		locals: { user },
		params: { persona: String(persona) },
		platform: { env: { DB: db } },
		url: new URL('http://localhost/efectivo')
	};
	try {
		await loadStatement(event as never);
		return 200;
	} catch (thrown) {
		if (isHttpError(thrown)) {
			return thrown.status;
		}
		throw thrown;
	}
}

async function screen(user: Actor = MANAGER): Promise<string> {
	const event = { locals: { user }, platform: { env: { DB: db } } };
	const data = await load(event as never);
	return render(Page, { props: { data } as never }).body;
}

// Where saving an entrega of the driver's `amount` sends the manager; `back` is the hidden field
// the statement's form posts.
async function locationAfterSaving(
	amount: string,
	back?: string,
	user: Actor = MANAGER
): Promise<string> {
	const formData = new FormData();
	formData.set('employee_id', String(driver.employeeId));
	formData.set('receiver_employee_id', String(receiver.employeeId));
	formData.set('amount', amount);
	formData.set('handover_date', DEPOSITS_CUTOVER);
	if (undefined !== back) {
		formData.set('volver', back);
	}
	const request = new Request('http://localhost/efectivo', {
		method: 'POST',
		body: formData
	});
	const action = user === MANAGER ? actions.default : receiveActions.default;
	try {
		await action({
			locals: { user },
			platform: { env: { DB: db } },
			request
		} as never);
	} catch (thrown) {
		if (isRedirect(thrown)) {
			return thrown.location;
		}
		throw thrown;
	}
	throw new Error('The action did not redirect');
}

test('nobody holding anything says so', async () => {
	expect(await screen()).toContain('Nadie tiene efectivo ni depósitos por entregar.');
});

test('a driver sees only their own row, at $0 too, and no «Registrar entrega»', async () => {
	const seller = await fixture.employee({ roles: ['SALES'], full_name: 'Ana Restrepo' });
	await collect(seller, '50.000');
	const body = await screen(driver);
	expect(body).toContain(`href="/efectivo/${driver.employeeId}"`);
	expect(body).not.toContain(`href="/efectivo/${seller.employeeId}"`);
	expect(body).toContain('Efectivo $0 · Depósitos $0');
	expect(body).not.toContain('Registrar entrega');
});

test("a Sales rep's «Registrar entrega» opens her form", async () => {
	const seller = await fixture.employee({ roles: ['SALES'], full_name: 'Ana Restrepo' });
	expect(await screen(seller)).toContain('href="/efectivo/recibir"');
});

test("a driver or Sales rep opens their own statement and gets a 404 on anyone else's; the manager opens both", async () => {
	const seller = await fixture.employee({ roles: ['SALES'], full_name: 'Ana Restrepo' });
	expect(await statementStatus(driver, driver.employeeId)).toBe(200);
	expect(await statementStatus(driver, seller.employeeId)).toBe(404);
	expect(await statementStatus(seller, seller.employeeId)).toBe(200);
	expect(await statementStatus(seller, driver.employeeId)).toBe(404);
	expect(await statementStatus(MANAGER, driver.employeeId)).toBe(200);
});

test('an entrega a Sales rep receives lands on her statement', async () => {
	const seller = await fixture.employee({ roles: ['SALES'], full_name: 'Ana Restrepo' });
	await collect(driver, '680.000');
	expect(await locationAfterSaving('680.000', undefined, seller)).toBe(
		`/efectivo/${seller.employeeId}`
	);
});

test('each holder shows Efectivo, Depósitos and their sum, links to their statement, and a totals row adds them up', async () => {
	await collect(driver, '680.000');
	await collect(driver, '300.000', 'SECURITY_DEPOSIT');
	const seller = await fixture.employee({ roles: ['SALES'], full_name: 'Ana Restrepo' });
	await collect(seller, '50.000');
	const body = await screen();
	expect(body).not.toContain('Nadie tiene efectivo');
	expect(body).toContain(`href="/efectivo/${driver.employeeId}"`);
	expect(body).toContain(`href="/efectivo/${seller.employeeId}"`);
	expect(body).toContain('Efectivo $680.000 · Depósitos $300.000');
	expect(body).toContain('$980.000');
	expect(body).toContain('Efectivo $50.000 · Depósitos $0');
	expect(body).toContain('$730.000');
	expect(body).toContain('$1.030.000');
	expect(body).toContain('href="/entrega-efectivo/registrar"');
});

test('saved from /efectivo, the entrega goes back there', async () => {
	await collect(driver, '680.000');
	expect(await locationAfterSaving('680.000')).toBe('/efectivo');
});

test("saved from a person's statement, the entrega goes back to it", async () => {
	await collect(driver, '680.000');
	expect(await locationAfterSaving('200.000', String(driver.employeeId))).toBe(
		`/efectivo/${driver.employeeId}`
	);
});

test('a statement that no longer opens after the save sends the manager to /efectivo', async () => {
	await collect(driver, '680.000');
	const login = await fixture.database
		.prepare('select id from users where username = ?')
		.get(driver.username);
	expect((await deactivateLogin(db, { id: String(login?.id) }, ADMIN)).ok).toBe(true);
	expect(await locationAfterSaving('680.000', String(driver.employeeId))).toBe('/efectivo');
});

test('an unreadable return field falls back to /efectivo', async () => {
	await collect(driver, '680.000');
	expect(await locationAfterSaving('200.000', 'https://evil.test')).toBe('/efectivo');
});
