import { render } from 'svelte/server';
import { expect, test, vi } from 'vitest';
import Auditoria from './reportes/auditoria/+page.svelte';
import Contactos from './contactos/+page.svelte';
import Inventario from './inventario/+page.svelte';
import Productos from './productos/+page.svelte';

vi.mock('$app/state', () => ({
	page: { url: new URL('http://localhost/lista?texto=zzz&restaurado=') }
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
	'%s shows «Filtros guardados» when restored filters leave no rows',
	(_name, listPage, data) => {
		const restored = render(listPage as never, {
			props: { data: { ...data, hasRestoredFilters: true } } as never
		});
		expect(restored.body).toContain('Filtros guardados');
		const typed = render(listPage as never, {
			props: { data: { ...data, hasRestoredFilters: false } } as never
		});
		expect(typed.body).not.toContain('Filtros guardados');
	}
);
