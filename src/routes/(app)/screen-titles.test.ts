import { render } from 'svelte/server';
import { beforeEach, expect, test } from 'vitest';
import { ADMIN, createFixture } from '#lib/server/db/fixture.ts';
import { useTestEnvironment } from '#lib/server/test-workers.ts';
import { load as loadSettings } from './configuracion/+page.server';
import SettingsPage from './configuracion/+page.svelte';
import { load as loadPayroll } from './configuracion/nomina/+page.server';
import PayrollPage from './configuracion/nomina/+page.svelte';
import EmployeePage from './horas/empleado/+page.svelte';
import TeamPage from './horas/equipo/+page.svelte';
import MyHoursPage from './horas/+page.svelte';
import AlistarPage from './alistar/+page.svelte';

const NAMES = [
	[
		'Alistar',
		AlistarPage,
		{ report: { from: '', to: '', totals: [], days: [] }, capturedAt: null, text: '' }
	],
	['Mi semana', MyHoursPage, { hours: null }],
	['Por empleado', EmployeePage, { hours: null, employees: [] }],
	['Equipo', TeamPage, { weekStart: '2026-07-27', today: '2026-07-31', team: [] }]
] as const;

beforeEach(() => {
	useTestEnvironment({ DB: createFixture().db });
});

function show(component: unknown, data: unknown) {
	const { head, body } = render(component as never, { props: { data } as never });
	return {
		title: head.match(/<title>([^<]*)<\/title>/)?.[1],
		h1: body.match(/<h1[^>]*>([^<]*)</)?.[1]
	};
}

test.each(NAMES)('«%s» is the screen title and the <title>', (name, component, data) => {
	expect(show(component, data)).toEqual({ title: `${name} · Banquetes Consuelo C`, h1: name });
});

test('the settings screens are «Empresa» and «Parámetros de nómina»', async () => {
	const event = { locals: { user: ADMIN } } as never;
	expect(show(SettingsPage, await loadSettings(event))).toEqual({
		title: 'Empresa · Banquetes Consuelo C',
		h1: 'Empresa'
	});
	expect(show(PayrollPage, await loadPayroll(event))).toEqual({
		title: 'Parámetros de nómina · Banquetes Consuelo C',
		h1: 'Parámetros de nómina'
	});
});
