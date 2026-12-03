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
import StatementPage from './[persona]/+page.svelte';
import { actions, load as loadForm } from './entrega/+page.server';
import FormPage from './entrega/+page.svelte';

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

async function statementBody(user: Actor, persona: number): Promise<string> {
	const event = {
		locals: { user },
		params: { persona: String(persona) },
		platform: { env: { DB: db } },
		url: new URL('http://localhost/efectivo')
	};
	const data = await loadStatement(event as never);
	return render(StatementPage, { props: { data } as never }).body;
}

// «Registrar entrega» as `user` opens it at `search`.
async function form(user: Actor, search = ''): Promise<string> {
	const event = {
		locals: { user },
		platform: { env: { DB: db } },
		url: new URL(`http://localhost/efectivo/entrega${search}`)
	};
	const data = await loadForm(event as never);
	return render(FormPage, { props: { data, form: null } as never }).body;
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

// Where saving an entrega of the driver's `amount` sends `user`; `back` is the hidden field the form
// posts when opened from a statement.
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
	try {
		await actions.default({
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
	expect(body).toContain('Efectivo $0 · Depósitos de clientes $0');
	expect(body).not.toContain('Registrar entrega');
});

test("a Sales rep's «Registrar entrega» opens the one form", async () => {
	const seller = await fixture.employee({ roles: ['SALES'], full_name: 'Ana Restrepo' });
	expect(await screen(seller)).toContain('href="/efectivo/entrega"');
});

test("a statement's «Registrar entrega» starts on that person and returns to it", async () => {
	await collect(driver, '680.000');
	expect(await statementBody(MANAGER, driver.employeeId ?? 0)).toContain(
		`href="/efectivo/entrega?de=${driver.employeeId}&amp;volver=${driver.employeeId}"`
	);
	expect(await statementBody(driver, driver.employeeId ?? 0)).not.toContain('Registrar entrega');
});

test("a Sales rep's own statement opens the form returning to it, never with herself as De", async () => {
	const seller = await fixture.employee({ roles: ['SALES'], full_name: 'Ana Restrepo' });
	expect(await statementBody(seller, seller.employeeId ?? 0)).toContain(
		`href="/efectivo/entrega?volver=${seller.employeeId}"`
	);
});

test('opened from a statement, picking another De makes going back follow the new giver', async () => {
	const seller = await fixture.employee({ roles: ['SALES'], full_name: 'Ana Restrepo' });
	await collect(driver, '680.000');
	await collect(seller, '50.000');
	const body = await form(MANAGER, `?de=${seller.employeeId}&volver=${driver.employeeId}`);
	expect(body).toContain(`name="volver" value="${seller.employeeId}"`);
	expect(body).not.toContain(`name="volver" value="${driver.employeeId}"`);
	expect(body).toContain(`href="/efectivo/${seller.employeeId}"`);
});

test('opened from /efectivo, picking another De keeps going back to /efectivo', async () => {
	const seller = await fixture.employee({ roles: ['SALES'], full_name: 'Ana Restrepo' });
	await collect(driver, '680.000');
	await collect(seller, '50.000');
	const body = await form(MANAGER, `?de=${seller.employeeId}`);
	expect(body).not.toContain('name="volver"');
});

test('an unreadable `volver` is dropped', async () => {
	await collect(driver, '680.000');
	expect(await form(MANAGER, '?volver=https://evil.test')).not.toContain('name="volver"');
});

test('the old cash-handover routes are gone', () => {
	const pages = Object.keys(import.meta.glob('/src/routes/**/+page*.{ts,svelte}'));
	const routes = pages.map((path) =>
		path
			.replace(/^\/src\/routes/, '')
			.replace(/\/\([^)]+\)/g, '')
			.replace(/\/\+page.*$/, '')
	);
	expect(routes).toContain('/efectivo/entrega');
	for (const gone of [
		'/entrega-efectivo',
		'/entrega-efectivo/[persona]',
		'/entrega-efectivo/registrar',
		'/efectivo/recibir',
		'/reportes/entrega-efectivo'
	]) {
		expect(routes).not.toContain(gone);
	}
});

test('a driver is refused at /efectivo/entrega', async () => {
	await expect(form(driver)).rejects.toMatchObject({ status: 403 });
});

test('opened with `de`, De starts on that person and the form posts `volver`', async () => {
	const seller = await fixture.employee({ roles: ['SALES'], full_name: 'Ana Restrepo' });
	await collect(driver, '680.000');
	await collect(seller, '50.000');
	const body = await form(MANAGER, `?de=${seller.employeeId}&volver=${seller.employeeId}`);
	expect(body).toMatch(new RegExp(`<option value="${seller.employeeId}" selected`));
	expect(body).toContain(`name="volver" value="${seller.employeeId}"`);
	expect(body).toContain('value="$50.000"');
	expect(body).toContain('>A<');
});

test('a Sales rep is not asked A', async () => {
	const seller = await fixture.employee({ roles: ['SALES'], full_name: 'Ana Restrepo' });
	await collect(driver, '680.000');
	const body = await form(seller);
	expect(body).toContain('value="$680.000"');
	expect(body).not.toContain('name="receiver_employee_id"');
	expect(body).not.toContain('name="volver"');
});

test("a driver or Sales rep opens their own statement and gets a 404 on anyone else's; the manager opens both", async () => {
	const seller = await fixture.employee({ roles: ['SALES'], full_name: 'Ana Restrepo' });
	expect(await statementStatus(driver, driver.employeeId)).toBe(200);
	expect(await statementStatus(driver, seller.employeeId)).toBe(404);
	expect(await statementStatus(seller, seller.employeeId)).toBe(200);
	expect(await statementStatus(seller, driver.employeeId)).toBe(404);
	expect(await statementStatus(MANAGER, driver.employeeId)).toBe(200);
});

test('a Sales rep saving from /efectivo goes back there', async () => {
	const seller = await fixture.employee({ roles: ['SALES'], full_name: 'Ana Restrepo' });
	await collect(driver, '680.000');
	expect(await locationAfterSaving('680.000', undefined, seller)).toBe('/efectivo');
});

test('a Sales rep saving from her statement goes back to it, the receiver being herself', async () => {
	const seller = await fixture.employee({ roles: ['SALES'], full_name: 'Ana Restrepo' });
	await collect(driver, '680.000');
	expect(await locationAfterSaving('680.000', String(seller.employeeId), seller)).toBe(
		`/efectivo/${seller.employeeId}`
	);
	expect(await statementBody(seller, seller.employeeId ?? 0)).toContain('$680.000');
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
	expect(body).toContain('Efectivo $680.000 · Depósitos de clientes $300.000');
	expect(body).toContain('$980.000');
	expect(body).toContain('Efectivo $50.000 · Depósitos de clientes $0');
	expect(body).toMatch(/<th class="num[^"]*">Depósitos de clientes<\/th>/);
	expect(body).toContain('$730.000');
	expect(body).toContain('$1.030.000');
	expect(body).toContain('href="/efectivo/entrega"');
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

test("with no range, the form reads from the giver's last entrega through today; Monto and the ticks follow it", async () => {
	await collect(driver, '680.000');
	await collect(driver, '300.000', 'SECURITY_DEPOSIT');
	const body = await form(MANAGER, `?de=${driver.employeeId}&volver=${driver.employeeId}`);
	expect(body).toMatch(new RegExp(`name="desde" type="date"[^>]* value="${DEPOSITS_CUTOVER}"`));
	expect(body).toMatch(new RegExp(`name="hasta" type="date"[^>]* value="${DEPOSITS_CUTOVER}"`));
	expect(body).toContain('value="$680.000"');
	expect(body).toMatch(/name="deposits" value="\d+" checked/);
	expect(body).toContain('$980.000');
});

test('a later range starts Monto at $0 with the old deposit unticked, the all-time figures unchanged', async () => {
	vi.setSystemTime(new Date('2026-12-09T17:00:00Z'));
	await collect(driver, '680.000');
	await collect(driver, '300.000', 'SECURITY_DEPOSIT');
	const body = await form(MANAGER, `?de=${driver.employeeId}&desde=2026-12-08&hasta=2026-12-09`);
	expect(body).toMatch(/name="desde" type="date"[^>]* value="2026-12-08"/);
	expect(body).toContain('value="$0"');
	expect(body).toMatch(/name="deposits" value="\d+"/);
	expect(body).not.toMatch(/name="deposits" value="\d+" checked/);
	expect(body).toContain('$980.000');
});
