import { isHttpError, isRedirect } from '@sveltejs/kit';
import { render } from 'svelte/server';
import { beforeEach, expect, test } from 'vitest';
import type { Actor } from '#lib/server/actor.ts';
import { createFixture, DRIVER, MANAGER, SALES, WAREHOUSE } from '#lib/server/db/fixture.ts';
import { useTestEnvironment } from '#lib/server/test-workers.ts';
import {
	listIncidents,
	reportIncident,
	setResponsibleParty
} from '#lib/server/services/incidents.ts';
import { BANNER_FIRST, CHECK_FIELDS, FORM_IS_NOVALIDATE, withoutComments } from '#lib/test-html.ts';
import IncidentCards from '../IncidentCards.svelte';
import { actions as reportActions, load as reportLoad } from './nueva/+page.server';
import ReportPage from './nueva/+page.svelte';
import { actions as incidentActions, load as incidentLoad } from './[id]/+page.server';
import CorrectPage from './[id]/+page.svelte';

let db: D1Database;
let orderId: number;
let chairs: number;

beforeEach(async () => {
	const fixture = createFixture();
	useTestEnvironment({ DB: fixture.db });
	db = fixture.db;
	chairs = await fixture.product({ name: 'Silla Tiffany dorada' });
	const client = await fixture.contact({ full_name: 'Laura Restrepo' });
	orderId = await fixture.order({
		client_id: client,
		status: 'DELIVERED',
		order_items: [{ product_id: chairs, qty: 10, unit_price: 2500 }]
	});
});

function eventOf(
	path: string,
	user: Actor,
	...[search, body = {}]: [Record<string, string>, Record<string, string>?]
) {
	const url = new URL(`http://localhost${path}`);
	for (const [name, value] of Object.entries(search)) {
		url.searchParams.set(name, value);
	}
	return {
		locals: { user },
		params: { id: path.split('/').pop() },
		request: new Request(url, { method: 'POST', body: new URLSearchParams(body) }),
		url
	};
}

async function thrownBy(run: () => unknown): Promise<unknown> {
	try {
		await run();
	} catch (error) {
		return error;
	}
	return null;
}

async function redirectOf(run: () => unknown): Promise<string | null> {
	const thrown = await thrownBy(run);
	return isRedirect(thrown) ? thrown.location : null;
}

function reportBody() {
	return {
		incident_description: 'Se rompió una silla',
		items: JSON.stringify([{ product_id: chairs, qty: 1, outcome: 'LOST' }])
	};
}

async function reported(user: Actor = DRIVER): Promise<number> {
	const result = await reportIncident(
		db,
		{
			order_id: orderId,
			incident_description: 'Se perdió',
			items: [{ product_id: chairs, qty: 2, outcome: 'LOST' }]
		},
		user
	);
	if (!result.ok) {
		throw new Error(result.message);
	}
	return result.id;
}

test('any login reports, and saving returns to Pedidos or to Despachos with its search kept', async () => {
	for (const user of [DRIVER, WAREHOUSE, SALES, MANAGER]) {
		const search = { pedido: String(orderId), volver: `/pedidos/${orderId}` };
		const event = eventOf('/novedades/nueva', user, search, reportBody());
		expect(await redirectOf(() => reportActions.default(event as never))).toBe(
			`/pedidos/${orderId}`
		);
	}
	const fromDespachos = eventOf(
		'/novedades/nueva',
		DRIVER,
		{ pedido: String(orderId), volver: `/despachos/${orderId}?q=Laura` },
		reportBody()
	);
	expect(await redirectOf(() => reportActions.default(fromDespachos as never))).toBe(
		`/despachos/${orderId}?q=Laura`
	);
});

test('the report form loads for any login, and cancelling goes back to where it started', async () => {
	for (const user of [DRIVER, WAREHOUSE, SALES, MANAGER]) {
		const search = { pedido: String(orderId), volver: `/despachos/${orderId}?q=Laura` };
		const data = await reportLoad(eventOf('/novedades/nueva', user, search) as never);
		expect(data).toMatchObject({ volver: `/despachos/${orderId}?q=Laura` });
	}
});

test('a forged return address falls back to the order’s own detail', async () => {
	for (const volver of ['https://evil.example/', '//evil.example', '/pedidos/999', '/caja']) {
		const event = eventOf(
			'/novedades/nueva',
			DRIVER,
			{ pedido: String(orderId), volver },
			reportBody()
		);
		expect(await redirectOf(() => reportActions.default(event as never))).toBe(
			`/despachos/${orderId}`
		);
	}
});

test('a refused report stays on the form with the service’s message', async () => {
	const event = eventOf('/novedades/nueva', DRIVER, { pedido: String(orderId) }, {});
	const result = await reportActions.default(event as never);
	expect(result).toMatchObject({ status: 400 });
});

test('the reporter corrects their own while the Responsable is undetermined, and not after', async () => {
	const id = await reported(DRIVER);
	const search = { volver: `/despachos/${orderId}` };
	const own = await incidentLoad(eventOf(`/novedades/${id}`, DRIVER, search) as never);
	expect(own).toMatchObject({ volver: `/despachos/${orderId}` });
	for (const user of [WAREHOUSE]) {
		const refused = await thrownBy(() =>
			incidentLoad(eventOf(`/novedades/${id}`, user, search) as never)
		);
		expect(isHttpError(refused, 403)).toBe(true);
	}
	await setResponsibleParty(db, { id, responsible_party: 'CLIENT' }, MANAGER);
	for (const user of [DRIVER, SALES, MANAGER]) {
		const refused = await thrownBy(() =>
			incidentLoad(eventOf(`/novedades/${id}`, user, search) as never)
		);
		expect(isHttpError(refused, 403)).toBe(true);
	}
});

test('a Sales rep corrects any unfrozen novedad and returns to Pedidos', async () => {
	const id = await reported(DRIVER);
	const search = { volver: `/pedidos/${orderId}` };
	const body = {
		incident_description: 'Llegaron rotas',
		items: JSON.stringify([{ product_id: chairs, qty: 1, outcome: 'LOST' }])
	};
	const event = eventOf(`/novedades/${id}`, SALES, search, body);
	expect(await redirectOf(() => incidentActions.default(event as never))).toBe(
		`/pedidos/${orderId}`
	);
});

test('a forged correction by someone who may not is refused like the screen refuses it', async () => {
	const id = await reported(DRIVER);
	const body = {
		incident_description: 'Llegaron rotas',
		items: JSON.stringify([{ product_id: chairs, qty: 1, outcome: 'LOST' }])
	};
	const event = eventOf(`/novedades/${id}`, WAREHOUSE, {}, body);
	expect(await incidentActions.default(event as never)).toMatchObject({ status: 400 });
});

test('Revertir: the reporter and Sales revert, a stranger is refused, all return to where they started', async () => {
	const own = await reported(DRIVER);
	const other = await reported(DRIVER);
	const search = { volver: `/despachos/${orderId}` };
	const body = { reason: 'Aparecieron' };
	const stranger = eventOf(`/novedades/${other}`, WAREHOUSE, search, body);
	expect(await incidentActions.revertir(stranger as never)).toMatchObject({ status: 400 });
	const reporter = eventOf(`/novedades/${own}`, DRIVER, search, body);
	expect(await redirectOf(() => incidentActions.revertir(reporter as never))).toBe(
		`/despachos/${orderId}`
	);
	const sales = eventOf(`/novedades/${other}`, SALES, { volver: `/pedidos/${orderId}` }, body);
	expect(await redirectOf(() => incidentActions.revertir(sales as never))).toBe(
		`/pedidos/${orderId}`
	);
});

test('Responsable: Sales and the Manager set it; Driver and Warehouse get a 403', async () => {
	const id = await reported(DRIVER);
	const body = { responsible_party: 'CLIENT' };
	for (const user of [DRIVER, WAREHOUSE]) {
		const event = eventOf(`/novedades/${id}`, user, {}, body);
		const refused = await thrownBy(() => incidentActions.responsable(event as never));
		expect(isHttpError(refused, 403)).toBe(true);
	}
	const event = eventOf(`/novedades/${id}`, SALES, { volver: `/pedidos/${orderId}` }, body);
	expect(await redirectOf(() => incidentActions.responsable(event as never))).toBe(
		`/pedidos/${orderId}`
	);
	expect((await listIncidents(db, orderId, MANAGER))[0].responsibleParty).toBe('CLIENT');
});

test('an unknown novedad is a 404', async () => {
	const refused = await thrownBy(() => incidentLoad(eventOf('/novedades/999', SALES, {}) as never));
	expect(isHttpError(refused, 404)).toBe(true);
});

async function sectionFor(user: Actor, volver = `/pedidos/${orderId}`): Promise<string> {
	const incidents = await listIncidents(db, orderId, user);
	const props = { incidents, volver, reportHref: '/novedades/nueva' };
	return withoutComments(render(IncidentCards, { props }).body);
}

test('the section offers only what the viewer’s rights allow, the same on either page', async () => {
	await reported(DRIVER);
	const driver = await sectionFor(DRIVER);
	expect(driver).toContain('Corregir');
	expect(driver).toContain('Revertir');
	expect(driver).not.toContain('Cambiar responsable');
	const warehouse = await sectionFor(WAREHOUSE);
	expect(warehouse).not.toContain('Corregir');
	expect(warehouse).not.toContain('Revertir');
	const sales = await sectionFor(SALES);
	expect(sales).toContain('Corregir');
	expect(sales).toContain('Revertir');
	expect(sales).toContain('Cambiar responsable');
	expect(sales).toContain('Reportar novedad');
	expect(sales).toContain(`/novedades/1?volver=%2Fpedidos%2F${orderId}`);
	await setResponsibleParty(db, { id: 1, responsible_party: 'CLIENT' }, MANAGER);
	const frozen = await sectionFor(SALES, `/despachos/${orderId}`);
	expect(frozen).not.toContain('>Corregir<');
	expect(frozen).toContain('Revertir');
});

test('the report form is novalidate, banner first, with «Descripción» and each «Resultado» outlined', async () => {
	const data = await reportLoad(
		eventOf('/novedades/nueva', DRIVER, { pedido: String(orderId) }) as never
	);
	const form = {
		message: CHECK_FIELDS,
		errors: {
			incident_description: 'Describe qué pasó',
			'items.0.outcome': 'Escoge qué pasó con el producto'
		}
	};
	const body = withoutComments(render(ReportPage, { props: { data, form } as never }).body);
	expect(body).toMatch(FORM_IS_NOVALIDATE);
	expect(body).toMatch(BANNER_FIRST);
	expect(body).toMatch(/<textarea[^>]*id="incident_description"[^>]*aria-invalid="true"/);
	expect(body).toContain('Describe qué pasó</p>');
});

test('each Resultado option carries its plain line on a correction', async () => {
	const id = await reported(DRIVER);
	const data = await incidentLoad(
		eventOf(`/novedades/${id}`, DRIVER, { volver: `/despachos/${orderId}` }) as never
	);
	const body = withoutComments(render(CorrectPage, { props: { data, form: null } as never }).body);
	for (const line of [
		'Se perdió, hay que reponerlo',
		'Se dañó y no tiene arreglo',
		'Se dañó pero se puede arreglar'
	]) {
		expect(body).toContain(line);
	}
});
