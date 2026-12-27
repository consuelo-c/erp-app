import { render } from 'svelte/server';
import { expect, test, vi } from 'vitest';
import Auditoria from './reportes/auditoria/+page.svelte';
import Contactos from './contactos/+page.svelte';
import Inventario from './inventario/+page.svelte';
import Productos from './productos/+page.svelte';

vi.mock('$app/state', () => ({
	page: { url: new URL('http://localhost/lista?texto=zzz') }
}));

const NO_MATCH = { search: 'zzz', page: 1 };

const emptyLists = [
	['Inventario', Inventario, { products: [], filters: NO_MATCH, canCount: true }],
	['Productos', Productos, { products: [], filters: NO_MATCH, canEdit: true }],
	[
		'Contactos',
		Contactos,
		{ contacts: [], labels: [], total: 0, pageCount: 1, filters: NO_MATCH, canEdit: true }
	],
	[
		'Auditoría',
		Auditoria,
		{ events: [], total: 0, pageCount: 1, filters: NO_MATCH, today: '2026-10-20', users: [] }
	]
] as const;

test.each(emptyLists)(
	'%s shows no «Filtros guardados» note and no extra clear button on a restored empty list',
	(_name, listPage, data) => {
		const { body } = render(listPage as never, { props: { data } as never });
		expect(body).not.toMatch(/Ver tod[oa]s|Ver esta semana/);
		expect(body).not.toContain('Filtros guardados');
	}
);
