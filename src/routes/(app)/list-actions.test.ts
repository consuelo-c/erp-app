import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import { withoutComments } from '#lib/test-html.ts';
import CotizacionesPage from './cotizaciones/+page.svelte';
import EfectivoPage from './efectivo/+page.svelte';
import EtiquetasPage from './configuracion/etiquetas/+page.svelte';
import LoginsPage from './logins/+page.svelte';
import PersonalPage from './personal/+page.svelte';

function html(component: never, data: unknown): string {
	return withoutComments(render(component, { props: { data } as never }).body);
}

function expectHeaderAction(body: string, href: string, label: string) {
	expect(body).toMatch(new RegExp(`class="list-action[^"]*" href="${href}"`));
	expect(body).toContain(label);
	expect(body).not.toContain('screen__action');
	expect(body.indexOf(label)).toBeLessThan(body.indexOf('<main'));
}

test('Cotizaciones: «Nueva cotización» in the header', () => {
	const data = { quotes: [], total: 0, pageCount: 1, filters: { page: 1 }, hasQuotes: true };
	expectHeaderAction(
		html(CotizacionesPage as never, data),
		'\\/cotizaciones\\/nueva',
		'Nueva cotización'
	);
});

test('Logins: «Nuevo login» in the header, with or without other logins', () => {
	for (const logins of [
		[],
		[{ id: 1, isActive: true, username: 'a', roles: [], employee: null }]
	]) {
		expectHeaderAction(
			html(LoginsPage as never, {
				logins,
				total: logins.length,
				pageCount: 1,
				filters: { status: 'activos', page: 1 }
			}),
			'\\/logins\\/nuevo',
			'Nuevo login'
		);
	}
});

test('Personal: «Nuevo empleado» in the header even with no employees', () => {
	expectHeaderAction(
		html(PersonalPage as never, {
			employees: [],
			total: 0,
			pageCount: 1,
			filters: { status: 'activos', page: 1 }
		}),
		'\\/personal\\/nuevo',
		'Nuevo empleado'
	);
});

test('Efectivo: «Registrar entrega» in the header', () => {
	const data = {
		holding: { people: [], depositsToReturn: 0, allows: { record: null, count: null } }
	};
	expectHeaderAction(
		html(EfectivoPage as never, data),
		'\\/efectivo\\/recibir',
		'Registrar entrega'
	);
});

test('Etiquetas: «Nueva etiqueta» is a button in the header, none at the bottom', () => {
	const body = html(EtiquetasPage as never, { labels: [] });
	expect(body).toMatch(/<button type="button" class="list-action[^"]*"/);
	expect(body).not.toContain('screen__action');
	expect(body.indexOf('Nueva etiqueta')).toBeLessThan(body.indexOf('<main'));
});
