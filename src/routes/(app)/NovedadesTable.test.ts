import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import { withoutComments } from '#lib/test-html.ts';
import NovedadesTable from './NovedadesTable.svelte';

function headingOf(qty: number): string {
	const incident = {
		status: 'ACTIVE',
		description: 'Se rompió',
		items: [{ name: 'Silla', qty, outcome: 'BROKEN', responsible: 'CLIENT' }]
	};
	return withoutComments(
		render(NovedadesTable, { props: { incidents: [incident], reportHref: null } } as never).body
	);
}

test('the heading counts one unit in the singular and many in the plural', () => {
	expect(headingOf(1)).toContain('Novedades (1 unidad)');
	expect(headingOf(3)).toContain('Novedades (3 unidades)');
});
