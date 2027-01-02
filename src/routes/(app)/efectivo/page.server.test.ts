import { isHttpError, isRedirect } from '@sveltejs/kit';
import { render } from 'svelte/server';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { Actor } from '#lib/server/actor.ts';
import { ADMIN, createFixture, MANAGER } from '#lib/server/db/fixture.ts';
import { useTestEnvironment } from '#lib/server/test-workers.ts';
import { recordCount } from '#lib/server/services/cash-handovers.ts';
import { deactivateLogin } from '#lib/server/services/logins.ts';
import { load } from './+page.server';
import Page from './+page.svelte';
import { load as loadStatement } from './[persona]/+page.server';
import { actions as countActions, load as loadCount } from './[persona]/cuadre/+page.server';
import CountPage from './[persona]/cuadre/+page.svelte';
import StatementPage from './[persona]/+page.svelte';
import { actions, load as loadForm } from './entrega/+page.server';
import FormPage from './entrega/+page.svelte';
import { BANNER_FIRST, CHECK_FIELDS, FORM_IS_NOVALIDATE, withoutComments } from '#lib/test-html.ts';

const text = (body: string) => withoutComments(body).replace(/\s+/g, ' ');
const plain = (body: string) =>
	text(body)
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ');

const TODAY = '2026-12-07';

let fixture: ReturnType<typeof createFixture>;
let db: D1Database;
let driver: Actor;
let receiver: Actor;

beforeEach(async () => {
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime(new Date(`${TODAY}T17:00:00Z`));
	fixture = createFixture();
	useTestEnvironment({ DB: fixture.db });
	({ db } = fixture);
	driver = await fixture.employee({ roles: ['DRIVER'], full_name: 'Carlos Ospina' });
	receiver = await fixture.employee({ roles: ['MANAGER'], full_name: 'Gloria Cárdenas' });
});

afterEach(() => {
	vi.useRealTimers();
});

async function collect(actor: Actor, amount: string, concept = 'INSTALLMENT'): Promise<void> {
	const line = { product_id: await fixture.product(), qty: 1, unit_price: 5_000_000 };
	const orderId = await fixture.order({
		status: 'OUT_FOR_DELIVERY',
		order_items: [line],
		deposit_amount: 300000
	});
	const payment = { concept, payment_method: 'CASH', amount, movement_date: TODAY };
	const result = await fixture.paymentAs(orderId, actor, payment);
	if (!result.ok) {
		throw new Error(JSON.stringify(result));
	}
}

async function statementBody(user: Actor, persona: number): Promise<string> {
	const event = {
		locals: { user },
		params: { persona: String(persona) },
		url: new URL('http://localhost/efectivo')
	};
	const data = await loadStatement(event as never);
	return render(StatementPage, { props: { data } as never }).body;
}

async function form(user: Actor, search = ''): Promise<string> {
	const event = {
		locals: { user },
		url: new URL(`http://localhost/efectivo/entrega${search}`)
	};
	const data = await loadForm(event as never);
	return render(FormPage, { props: { data, form: null } as never }).body;
}

async function statementStatus(user: Actor, persona: number | null): Promise<number> {
	const event = {
		locals: { user },
		params: { persona: String(persona) },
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
	const event = { locals: { user } };
	const data = await load(event as never);
	return render(Page, { props: { data } as never }).body;
}

async function locationAfterSaving(
	amount: string,
	back?: string,
	user: Actor = MANAGER
): Promise<string> {
	const formData = new FormData();
	formData.set('employee_id', String(driver.employeeId));
	formData.set('receiver_employee_id', String(receiver.employeeId));
	formData.set('amount', amount);
	formData.set('handover_date', TODAY);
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

test('an entrega above what the giver has still saves, typed with its separators', async () => {
	await collect(driver, '680.000');
	expect(await locationAfterSaving('$1.200.000')).toBe('/efectivo');
});

test('nobody holding anything says so', async () => {
	expect(await screen()).toContain('Nadie tiene efectivo por entregar.');
});

test('a driver sees only their own row, at $0 too, and no «Registrar entrega»', async () => {
	const seller = await fixture.employee({ roles: ['SALES'], full_name: 'Ana Restrepo' });
	await collect(seller, '50.000');
	const body = await screen(driver);
	expect(body).toContain('href="/efectivo/mi-efectivo"');
	expect(body).not.toContain(`de=${seller.employeeId}`);
	expect(body).toContain('Última entrega: Nunca');
	expect(body).not.toContain('Registrar entrega');
});

test("a Sales rep's «Registrar entrega» opens the one form", async () => {
	const seller = await fixture.employee({ roles: ['SALES'], full_name: 'Ana Restrepo' });
	expect(await screen(seller)).toContain('href="/efectivo/recibir"');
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
	const body = await form(receiver, `?de=${seller.employeeId}&volver=${seller.employeeId}`);
	expect(body).toMatch(new RegExp(`<option value="${seller.employeeId}" selected`));
	expect(body).toContain(`name="volver" value="${seller.employeeId}"`);
	expect(body).toContain('<span>Tiene</span><span>$50.000</span>');
	expect(body).toContain('>A<');
});

test('a Sales rep is not asked A', async () => {
	const seller = await fixture.employee({ roles: ['SALES'], full_name: 'Ana Restrepo' });
	await collect(driver, '680.000');
	const body = await form(seller);
	expect(body).toContain('<span>Tiene</span><span>$680.000</span>');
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

test('the list shows each holder with Tiene and their last entrega, then the total and the deposits once', async () => {
	await collect(driver, '680.000');
	await collect(driver, '300.000', 'SECURITY_DEPOSIT');
	const seller = await fixture.employee({ roles: ['SALES'], full_name: 'Ana Restrepo' });
	await collect(seller, '50.000');
	const body = text(await screen());
	expect(body.match(/Depósitos por devolver/g)).toHaveLength(1);
	expect(body).toContain('Depósitos por devolver (de todos los clientes)');
	expect(body).toContain('$300.000');
	expect(body).toContain(`href="/efectivo/recibir?de=${driver.employeeId}"`);
	expect(body).toContain(`href="/efectivo/recibir?de=${seller.employeeId}"`);
	expect(body).toContain('$980.000');
	expect(body).toContain('$50.000');
	expect(body).toContain('Tiene');
	expect(body).toContain('Última entrega: Nunca');
	expect(body).toContain('Total por entregar');
	expect(body).toContain('$1.030.000');
	expect(body).not.toContain('<table');
	expect(body).toContain('href="/efectivo/recibir"');
});

test('the total shows only when the list has more than one row; a driver still reads the deposits', async () => {
	await collect(driver, '680.000');
	await collect(driver, '300.000', 'SECURITY_DEPOSIT');
	const alone = text(await screen(driver));
	expect(alone).not.toContain('Total por entregar');
	expect(alone).toContain('Depósitos por devolver (de todos los clientes)');
});

test('«Cuadrar» ends each row for whoever counts cash, linking to that cuadre', async () => {
	await collect(driver, '680.000');
	const seller = await fixture.employee({ roles: ['SALES'], full_name: 'Ana Restrepo' });
	expect(await screen()).toContain(`href="/efectivo/cuadre?persona=${driver.employeeId}"`);
	expect(await screen(driver)).not.toContain('Cuadrar');
	expect(await screen(seller)).not.toContain('/cuadre');
});

test('the entrega form and the statement no longer carry Depósitos por devolver', async () => {
	await collect(driver, '680.000');
	await collect(driver, '300.000', 'SECURITY_DEPOSIT');
	expect(await form(receiver, `?de=${driver.employeeId}`)).not.toContain('Depósitos por devolver');
	expect(await statementBody(MANAGER, driver.employeeId ?? 0)).not.toContain(
		'Depósitos por devolver'
	);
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

test('Monto opens empty so the receiver counts; Tiene still shows', async () => {
	await collect(driver, '680.000');
	await collect(driver, '300.000', 'SECURITY_DEPOSIT');
	const body = await form(receiver, `?de=${driver.employeeId}`);
	expect(body).not.toMatch(/name="amount"[^>]*value="[^"]/);
	expect(body).not.toContain('name="deposits"');
	const flat = text(body);
	expect(flat).toContain('<span>Tiene</span><span>$980.000</span>');
});

test('a Sales rep sees Monto empty too', async () => {
	const seller = await fixture.employee({ roles: ['SALES'], full_name: 'Ana Restrepo' });
	await collect(driver, '680.000');
	expect(await form(seller, `?de=${driver.employeeId}`)).not.toMatch(
		/name="amount"[^>]*value="[^"]/
	);
});

test('the live line says what the giver is left with', async () => {
	await collect(driver, '680.000');
	await collect(driver, '300.000', 'SECURITY_DEPOSIT');
	const body = withoutComments(await form(receiver, `?de=${driver.employeeId}`)).replace(
		/\s+/g,
		' '
	);
	expect(body).toContain('Queda con $980.000');
});

test('a person who never handed over reads so; their page has no date filter', async () => {
	await collect(driver, '680.000');
	const body = plain(await statementBody(MANAGER, driver.employeeId ?? 0));
	expect(body).toContain('Inicio $0');
	expect(body).toContain('Carlos Ospina nunca ha entregado efectivo.');
	expect(body).toContain('+ Pagos de pedidos');
	expect(body).toContain('= Tiene');
	expect(body).not.toContain('name="desde"');
	expect(plain(await statementBody(driver, driver.employeeId ?? 0))).toContain('Inicio $0');
});

test('a statement opens with Inicio and hides its $0 lines', async () => {
	await collect(driver, '680.000');
	const body = plain(await statementBody(MANAGER, driver.employeeId ?? 0));
	expect(body).toContain('Inicio $0');
	expect(body).toContain('+ Pagos de pedidos');
	expect(body).not.toContain('+ Depósitos recibidos');
	expect(body).not.toContain('− Gastos');
	expect(body.indexOf('Inicio')).toBeLessThan(body.indexOf('+ Pagos de pedidos'));
});

test('after an entrega, the page opens on it and names its receiver', async () => {
	await collect(driver, '680.000');
	await locationAfterSaving('600.000');
	const body = plain(await statementBody(MANAGER, driver.employeeId ?? 0));
	expect(body).toContain('Inicia el Lun 7 dic con $80.000');
	expect(body).toContain('después de su última entrega a Gloria Cárdenas');
});

test("«Ver entregas anteriores» and «Cuadrar» are the drawer's", async () => {
	const managers = await statementBody(MANAGER, driver.employeeId ?? 0);
	const range = `desde=2026-11-08&amp;hasta=${TODAY}`;
	const back = encodeURIComponent(`/efectivo/${driver.employeeId}`);
	expect(managers).toContain(
		`href="/entregas-de-efectivo?persona=${driver.employeeId}&amp;${range}&amp;volver=${back}"`
	);
	expect(managers).toContain(`href="/efectivo/${driver.employeeId}/cuadre"`);
	const drivers = await statementBody(driver, driver.employeeId ?? 0);
	expect(drivers).not.toContain('Ver entregas anteriores');
	expect(drivers).not.toContain('/cuadre');
});

async function saveCount(counted: string, user: Actor = MANAGER) {
	const formData = new FormData();
	formData.set('counted', counted);
	const event = {
		locals: { user },
		params: { persona: String(driver.employeeId) },
		request: new Request('http://localhost/efectivo', { method: 'POST', body: formData })
	};
	try {
		return await countActions.default(event as never);
	} catch (thrown) {
		if (isRedirect(thrown)) {
			return thrown.location;
		}
		throw thrown;
	}
}

test("a cuadre saves back on the person's page, which then opens on it", async () => {
	await collect(driver, '680.000');
	expect(await saveCount('650.000')).toBe(`/efectivo/${driver.employeeId}`);
	const body = plain(await statementBody(MANAGER, driver.employeeId ?? 0));
	expect(body).toContain('Inicia el Lun 7 dic con $650.000');
	expect(body).toContain('cuadre del');
	expect(await saveCount('')).toMatchObject({ status: 400 });
});

test('only the drawer opens or saves a cuadre', async () => {
	const seller = await fixture.employee({ roles: ['SALES'] });
	const event = (user: Actor) => ({
		locals: { user },
		params: { persona: String(driver.employeeId) }
	});
	await expect(loadCount(event(seller) as never)).rejects.toMatchObject({ status: 403 });
	await expect(saveCount('0', driver)).rejects.toMatchObject({ status: 403 });
	await expect(loadCount(event(MANAGER) as never)).resolves.toMatchObject({
		person: { employeeId: driver.employeeId }
	});
});

test('the entrega and the cuadre forms are novalidate, banner first, with their wrong fields outlined', async () => {
	await collect(driver, '680.000');
	const entrega = withoutComments(
		render(FormPage, {
			props: {
				data: await loadForm({
					locals: { user: MANAGER },
					url: new URL('http://localhost/efectivo/entrega')
				} as never),
				form: { message: CHECK_FIELDS, errors: { amount: 'Escribe el valor recibido' } }
			} as never
		}).body
	);
	const handover = /<form[^>]*id="handover"[\s\S]*?<\/form>/.exec(entrega)?.[0] ?? '';
	expect(handover).toMatch(FORM_IS_NOVALIDATE);
	expect(handover).toMatch(BANNER_FIRST);
	expect(handover).toMatch(/<input[^>]*id="amount"[^>]*aria-invalid="true"/);
	expect(handover).toContain('Escribe el valor recibido</p>');

	const count = withoutComments(
		render(CountPage, {
			props: {
				data: await loadCount({
					locals: { user: MANAGER },
					params: { persona: String(driver.employeeId) }
				} as never),
				form: { message: CHECK_FIELDS, errors: { counted: 'Escribe el efectivo contado' } }
			} as never
		}).body
	);
	expect(count).toMatch(FORM_IS_NOVALIDATE);
	expect(count).toMatch(BANNER_FIRST);
	expect(count).toMatch(/<input[^>]*id="counted"[^>]*aria-invalid="true"/);
});

test('the entrega form load brings the giver’s latest cuadre, and none when they have none', async () => {
	await collect(driver, '100.000');
	const load = async () =>
		loadForm({
			locals: { user: MANAGER },
			url: new URL('http://localhost/efectivo/entrega')
		} as never);
	expect(await load()).toMatchObject({ latestCuadres: {} });
	await recordCount(db, { employee_id: String(driver.employeeId), counted: '100.000' }, MANAGER);
	expect(Object.values(((await load()) as { latestCuadres: object }).latestCuadres)).toEqual([
		{ name: 'Carlos Ospina', date: TODAY, sequence: expect.any(Number) }
	]);
});

test('the cuadre opens with its lead line, then Tiene, Efectivo contado, Diferencia and Nota', async () => {
	await collect(driver, '680.000');
	const body = text(
		render(CountPage, {
			props: {
				data: await loadCount({
					locals: { user: MANAGER },
					params: { persona: String(driver.employeeId) }
				} as never),
				form: null
			} as never
		}).body
	);
	const lead = body.indexOf('Cuenta el efectivo de Carlos Ospina y escribe cuánto hay.');
	const tiene = body.indexOf('<b>$680.000</b>');
	const counted = body.indexOf('Efectivo contado');
	const band = body.indexOf('Diferencia');
	const note = body.indexOf('Nota (opcional)');
	expect(lead).toBeGreaterThanOrEqual(0);
	expect(lead).toBeLessThan(tiene);
	expect(tiene).toBeLessThan(counted);
	expect(counted).toBeLessThan(band);
	expect(band).toBeLessThan(note);
	expect(body).toContain('—');
	expect(body).not.toContain('¿Registrar la diferencia?');
});
