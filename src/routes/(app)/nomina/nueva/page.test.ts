import { isHttpError, isRedirect } from '@sveltejs/kit';
import { BANNER_FIRST, CHECK_FIELDS, FORM_IS_NOVALIDATE, withoutComments } from '#lib/test-html.ts';
import { render } from 'svelte/server';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createFixture, DRIVER, MANAGER, SALES, WAREHOUSE } from '#lib/server/db/fixture.ts';
import { useTestEnvironment } from '#lib/server/test-workers.ts';
import { openWeek, payRun, type Draft } from '#lib/server/services/payroll.ts';
import * as receipt from '../[id]/comprobante/+page.server';
import * as byId from '../[id]/+page.server';
import * as history from '../[id]/historial/+page.server';
import HistoryPage from '../[id]/historial/+page.svelte';
import ByIdPage from '../[id]/+page.svelte';
import * as bare from './+page.server';
import * as chosen from './[empleado]/[semana]/+page.server';
import Page from './[empleado]/[semana]/+page.svelte';

const WEEK = '2026-10-12';

let db: D1Database;
let employeeId: number;

beforeEach(async () => {
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime(new Date('2026-10-17T17:00:00Z'));
	const fixture = createFixture();
	useTestEnvironment({ DB: fixture.db });
	({ db } = fixture);
	const ana = await fixture.employee({
		roles: ['WAREHOUSE'],
		full_name: 'Ana Pérez',
		start: '2026-07-01'
	});
	employeeId = Number(ana.employeeId);
});

afterEach(() => {
	vi.useRealTimers();
});

const cookies = { get: () => undefined, set: () => {}, delete: () => {} };

function eventFor(fields: object = {}, user = MANAGER, extra: Record<string, string> = {}) {
	const body = new URLSearchParams(fields as Record<string, string>);
	const query = new URLSearchParams(extra);
	return {
		cookies,
		locals: { user },
		params: { empleado: String(employeeId), semana: WEEK },
		url: new URL(`http://localhost/nomina?${query}`),
		request: new Request('http://localhost/nomina', { method: 'POST', body })
	};
}

async function screenOf(form: unknown = null): Promise<string> {
	const { runId } = await draft();
	if (null !== runId) {
		const data = await byId.load({ ...eventFor(), params: { id: String(runId) } } as never);
		return withoutComments(render(ByIdPage, { props: { data, form } as never }).body);
	}
	const data = await chosen.load(eventFor() as never);
	return withoutComments(render(Page, { props: { data, form } as never }).body);
}

async function draft(): Promise<Draft> {
	const week = await openWeek(db, { employeeId, week: WEEK }, MANAGER);
	return week!.draft!;
}

async function settlementForm(): Promise<Record<string, string>> {
	const saved = await draft();
	const values: Record<string, string> = {
		employee_id: String(employeeId),
		period_start: WEEK,
		week_number: String(saved.weekNumber),
		payment_date: saved.paymentDate,
		payment_method: 'CASH',
		LOANS: '0',
		OTHER: '0'
	};
	for (const line of saved.earnings) {
		values[line.concept] = String(null === line.qty ? line.amount : line.qty);
	}
	return values;
}

async function pay(): Promise<number> {
	await bare.actions.guardar(eventFor(await settlementForm()) as never);
	const saved = await draft();
	const paid = await payRun(
		db,
		{
			liquidacion: saved.runId,
			net_pay: saved.netPay,
			payment_method: 'CASH',
			movement_date: saved.paymentDate
		},
		MANAGER
	);
	if (!paid.ok) {
		throw new Error(paid.message);
	}
	return paid.id;
}

test('«Notas internas» and «Agregar nota» show only once the week has its payroll run', async () => {
	const unsaved = await screenOf();
	expect(unsaved).not.toContain('Notas internas');
	expect(unsaved).not.toContain('Agregar nota');
	expect(await bare.actions.guardar(eventFor(await settlementForm()) as never)).toEqual({
		saved: true
	});
	const saved = await screenOf();
	expect(saved).toContain('Notas internas (0)');
	expect(saved).toContain('Agregar nota');
	expect(saved).toContain(`name="id" value="${(await draft()).runId}"`);
});

test('a paid payroll takes notas, and its author may change one', async () => {
	await pay();
	const { runId } = await draft();
	const added = await bare.actions.agregarNota(
		eventFor({ id: String(runId), text: 'Se le prestaron $50.000' }) as never
	);
	expect(added).toEqual({ noteAdded: true });
	const html = await screenOf(added);
	expect(html).toContain('Notas internas (1)');
	expect(html).toMatch(
		/Se le prestaron \$50\.000[\s\S]*manager · [^<]*·\s*<button[^>]*>\s*Cambiar/
	);
	const [note] = (await draft()).notes;
	const changed = { note_id: String(note.id), text: 'Se le prestaron $60.000' };
	expect(await bare.actions.cambiarNota(eventFor(changed) as never)).toEqual({ noteChanged: true });
	expect((await draft()).notes[0].text).toBe('Se le prestaron $60.000');
	expect(
		await bare.actions.agregarNota(eventFor({ id: String(runId), text: ' ' }) as never)
	).toMatchObject({ status: 400, data: { addNoteMessage: 'Escribe la nota' } });
});

test("only ADMIN and MANAGER add a payroll's notas", async () => {
	await bare.actions.guardar(eventFor(await settlementForm()) as never);
	const { runId } = await draft();
	for (const user of [SALES, WAREHOUSE, DRIVER]) {
		const added = Promise.resolve().then(() =>
			bare.actions.agregarNota(eventFor({ id: String(runId), text: 'Nota' }, user) as never)
		);
		expect(isHttpError(await added.catch((thrown: unknown) => thrown), 403)).toBe(true);
	}
	expect((await draft()).notes).toEqual([]);
});

test('«nueva» sends an employee and week that already have a run to that run', async () => {
	await bare.actions.guardar(eventFor(await settlementForm()) as never);
	const { runId } = await draft();
	const thrown = await Promise.resolve(chosen.load(eventFor() as never)).catch(
		(error: unknown) => error
	);
	expect(isRedirect(thrown)).toBe(true);
	expect((thrown as { location: string }).location).toBe(`/nomina/${runId}`);
});

test('«nueva» without parameters opens the current week for the first employee', async () => {
	const data = (await bare.load({ ...eventFor(), params: {} } as never)) as {
		week: { periodStart: string; draft: { employeeId: number } };
	};
	expect(data.week.periodStart).toBe(WEEK);
	expect(data.week.draft.employeeId).toBe(employeeId);
});

test('«nueva» opens the employee and week in the path', async () => {
	const data = (await chosen.load({
		...eventFor(),
		params: { empleado: String(employeeId), semana: '2026-10-05' }
	} as never)) as { week: { periodStart: string; draft: { employeeId: number } } };
	expect(data.week.periodStart).toBe('2026-10-05');
	expect(data.week.draft.employeeId).toBe(employeeId);
});

test('«nueva» in a week nobody worked loads empty and keeps the employee for the week arrows', async () => {
	const empty = '2026-06-01';
	const data = (await chosen.load({
		...eventFor(),
		params: { empleado: String(employeeId), semana: empty }
	} as never)) as { week: { periodStart: string; draft: null }; employeeId: string };
	expect(data.week.periodStart).toBe(empty);
	expect(data.week.draft).toBeNull();
	expect(data.employeeId).toBe(String(employeeId));
	const html = render(Page, { props: { data, form: null } as never }).body;
	expect(html).toContain(`/nomina/nueva/${employeeId}/2026-05-25`);
	expect(html).toContain(`/nomina/nueva/${employeeId}/2026-06-08`);
});

test('«nueva» treats an invalid week in the path as the current week and an unknown employee as missing', async () => {
	const data = (await chosen.load({
		...eventFor(),
		params: { empleado: String(employeeId), semana: 'basura' }
	} as never)) as { week: { periodStart: string } };
	expect(data.week.periodStart).toBe(WEEK);
	const missing = await Promise.resolve(
		chosen.load({ ...eventFor(), params: { empleado: '9999', semana: WEEK } } as never)
	).catch((error: unknown) => error);
	expect(isHttpError(missing, 404)).toBe(true);
});

test('/nomina/[id] shows the form to finish a draft and the paid view for a paid run', async () => {
	await bare.actions.guardar(eventFor(await settlementForm()) as never);
	const { runId } = await draft();
	const params = { id: String(runId) };
	const open = async () => {
		const data = await byId.load({ ...eventFor(), params } as never);
		return withoutComments(render(ByIdPage, { props: { data, form: null } as never }).body);
	};
	const drafted = await open();
	expect(drafted).toContain('Guardar borrador');
	expect(drafted).not.toContain('Imprimir comprobante');
	await pay();
	const paid = await open();
	expect(paid).not.toContain('Guardar borrador');
	expect(paid).toContain('Esta liquidación está');
	expect(paid).toContain(`href="/nomina/${runId}/comprobante"`);
});

test('/nomina/[id] is a 404 for a missing run', async () => {
	const thrown = await Promise.resolve(
		byId.load({ ...eventFor(), params: { id: '9999' } } as never)
	).catch((error: unknown) => error);
	expect(isHttpError(thrown, 404)).toBe(true);
});

test('the comprobante loads for a paid run only, at /nomina/[id]/comprobante', async () => {
	await bare.actions.guardar(eventFor(await settlementForm()) as never);
	const { runId } = await draft();
	const open = () =>
		receipt.load({ ...eventFor(), params: { id: String(runId) } } as never) as Promise<{
			receipt: { payment: { employeeName: string } };
		}>;
	expect(isHttpError(await open().catch((error: unknown) => error), 404)).toBe(true);
	await pay();
	expect((await open()).receipt.payment.employeeName).toBe('Ana Pérez');
	const missing = Promise.resolve(receipt.load({ ...eventFor(), params: { id: '9999' } } as never));
	expect(isHttpError(await missing.catch((error: unknown) => error), 404)).toBe(true);
});

test('«Pagar» saves the draft with its validation and opens /pagos only if the save succeeds', async () => {
	const form = await settlementForm();
	const refused = await bare.actions.guardar(
		eventFor({ ...form, week_number: '', pagar: '1' }) as never
	);
	expect(refused).toMatchObject({ status: 400 });
	expect((await draft()).runId).toBeNull();
	const thrown = await Promise.resolve(
		bare.actions.guardar(eventFor({ ...form, pagar: '1' }) as never)
	).catch((error: unknown) => error);
	expect(isRedirect(thrown)).toBe(true);
	const { runId } = await draft();
	expect((thrown as { location: string }).location).toBe(`/pagos?liquidacion=${runId}`);
	expect(await bare.actions.guardar(eventFor(form) as never)).toEqual({ saved: true });
});

test('the borrador has «Guardar borrador» and «Pagar», no «Pago» section and no ?/pagar action', async () => {
	await bare.actions.guardar(eventFor(await settlementForm()) as never);
	const html = await screenOf();
	expect(html).toContain('Neto a pagar');
	expect(html).toContain('Guardar borrador');
	expect(html).toMatch(/<button[^>]*name="pagar"[^>]*>\s*Pagar\s*</);
	expect(html).toContain('queda congelada');
	expect(html).not.toContain('Medio de pago');
	expect(html).not.toContain('?/pagar');
	expect(bare.actions).not.toHaveProperty('pagar');
});

test('a paid run offers «Imprimir comprobante», «Agregar nota» and its Caja movement, and says «Pago registrado» after paying', async () => {
	const movementId = await pay();
	const { runId } = await draft();
	const params = { id: String(runId) };
	const open = async (extra: Record<string, string> = {}) => {
		const data = await byId.load({ ...eventFor({}, MANAGER, extra), params } as never);
		return withoutComments(render(ByIdPage, { props: { data, form: null } as never }).body);
	};
	const paid = await open();
	expect(paid).toContain('Imprimir comprobante');
	expect(paid).toContain('Agregar nota');
	expect(paid).toContain(`href="/caja/${movementId}?volver=`);
	expect(paid).not.toContain('Pago registrado');
	expect(paid).not.toContain('Medio de pago');
	expect(await open({ pago: String(movementId) })).toContain('Pago registrado');
});

test('«Anular pago» is the last entry of a paid run, asks a reason, reopens the borrador and shows in Historial only', async () => {
	const movementId = await pay();
	const { runId } = await draft();
	const params = { id: String(runId) };
	const open = async () => {
		const data = await byId.load({ ...eventFor(), params } as never);
		return withoutComments(render(ByIdPage, { props: { data, form: null } as never }).body);
	};
	const paid = await open();
	expect(paid.lastIndexOf('Anular pago')).toBeGreaterThan(paid.lastIndexOf('Agregar nota'));
	expect(paid).toContain('action="?/anularPago"');
	const refused = await bare.actions.anularPago({
		...eventFor({ id: String(runId), reason: ' ' })
	} as never);
	expect(refused).toMatchObject({ status: 400, data: { annulMessage: expect.any(String) } });
	const annulled = await bare.actions.anularPago(
		eventFor({ id: String(runId), reason: 'Cuenta equivocada' }) as never
	);
	expect(annulled).toEqual({ annulled: true });
	const reopened = await open();
	expect(reopened).toContain('Guardar borrador');
	expect(reopened).not.toContain('Anular pago');
	expect(reopened).not.toContain('Pago anulado');
	const data = await history.load({ ...eventFor(), params } as never);
	const html = withoutComments(render(HistoryPage, { props: { data } as never }).body);
	expect(html).toContain('Pago anulado');
	expect(html).toContain('Cuenta equivocada');
	expect(html).toContain(`href="/caja/${movementId}?volver=`);
	expect(html).toContain(`href="/caja/${movementId + 1}?volver=`);
});

test('the settlement form is novalidate, banner first, with its wrong lines outlined', async () => {
	const body = await screenOf({
		message: CHECK_FIELDS,
		errors: { week_number: 'Escribe la semana' },
		values: {}
	});
	const settlement = /<form[^>]*id="settlement"[\s\S]*?<\/form>/.exec(body)?.[0] ?? '';
	expect(settlement).toMatch(FORM_IS_NOVALIDATE);
	expect(settlement).toMatch(BANNER_FIRST);
	expect(settlement).toMatch(/<input[^>]*id="week_number"[^>]*aria-invalid="true"/);
	expect(settlement).toContain('Escribe la semana</p>');
});
