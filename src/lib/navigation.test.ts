import { expect, test } from 'vitest';
import {
	findCurrentHref,
	findPageLabel,
	findSheetParent,
	getBarSlots,
	getMenu,
	getParentPages,
	getPageNumbers,
	hasSheetList,
	type MenuEntry
} from './navigation';

/** A login's menu as `Parent: Child, Child`, one line per parent. */
function outline(menu: MenuEntry[]): string[] {
	return menu.map(({ label, children }) =>
		[label, children.map((child) => child.label).join(', ')].filter(Boolean).join(': ')
	);
}

test('ADMIN sees the whole tree, in its order', () => {
	expect(outline(getMenu(['ADMIN']))).toEqual([
		'Despachos',
		'Pedidos: Cotizaciones',
		'Productos/Inventario: Nuevo conteo, Confirmar conteo',
		'Contactos',
		'Pagos/Efectivo: Cuentas de cobro, Movimiento, Entrega de efectivo',
		'Nómina: Nómina, Horas, Logins',
		'Reportes: Planilla horas, Movimientos caja, Entregas de efectivo, Pérdidas y ganancias, Subalquiler, Auditoría',
		'Configuración: Nómina, Festivos, Ayuda, Términos, Etiquetas',
		'Ayuda'
	]);
});

test('each role sees only what it opens; two roles see the union', () => {
	expect(outline(getMenu(['MANAGER']))).toContain('Nómina: Nómina, Horas');
	expect(outline(getMenu(['SALES']))).toEqual([
		'Despachos',
		'Pedidos: Cotizaciones',
		'Productos/Inventario',
		'Contactos',
		'Pagos/Efectivo: Cuentas de cobro',
		'Efectivo por entregar',
		'Nómina: Horas',
		'Reportes: Subalquiler',
		'Ayuda'
	]);
	expect(outline(getMenu(['WAREHOUSE']))).toEqual([
		'Despachos',
		'Productos/Inventario: Nuevo conteo',
		'Nómina: Horas',
		'Ayuda'
	]);
	expect(outline(getMenu(['DRIVER']))).toEqual([
		'Despachos',
		'Productos/Inventario: Nuevo conteo',
		'Efectivo por entregar',
		'Nómina: Horas',
		'Ayuda'
	]);
	expect(outline(getMenu(['SALES', 'WAREHOUSE']))).toContain('Productos/Inventario: Nuevo conteo');
});

test('a parent without its own page, or one the login cannot open, opens its first child', () => {
	const admin = getMenu(['ADMIN']);
	expect(admin.find(({ label }) => 'Pagos/Efectivo' === label)?.href).toBe('/cuentas-de-cobro');
	expect(admin.find(({ label }) => 'Reportes' === label)?.href).toBe('/horas/equipo');
	const sales = getMenu(['SALES']);
	expect(sales.find(({ label }) => 'Reportes' === label)?.href).toBe('/reportes/subalquiler');
	expect(admin.find(({ label }) => 'Configuración' === label)?.href).toBe('/configuracion');
	const noRole = getMenu([]);
	expect(outline(noRole)).toEqual(['Despachos', 'Nómina: Horas', 'Ayuda']);
	expect(noRole.find(({ label }) => 'Nómina' === label)).toMatchObject({
		href: '/horas',
		ownHref: undefined
	});
	expect(getMenu(['WAREHOUSE']).find(({ label }) => 'Productos/Inventario' === label)?.href).toBe(
		'/inventario'
	);
	expect(getMenu(['DRIVER']).find(({ label }) => 'Productos/Inventario' === label)?.href).toBe(
		'/inventario'
	);
	expect(getMenu(['DRIVER']).find(({ label }) => 'Nómina' === label)?.href).toBe('/horas');
});

test('the most specific path is the current page', () => {
	const menu = getMenu(['ADMIN']);
	expect(findCurrentHref(menu, '/horas/equipo')).toBe('/horas/equipo');
	expect(findCurrentHref(menu, '/horas/empleado')).toBe('/horas');
	expect(findCurrentHref(menu, '/caja/registrar')).toBe('/caja/registrar');
	expect(findCurrentHref(menu, '/caja')).toBe('/caja');
	expect(findCurrentHref(menu, '/inventario/revisar/3')).toBe('/inventario/revisar');
	expect(findCurrentHref(menu, '/configuracion/nomina')).toBe('/configuracion/nomina');
	expect(findCurrentHref(menu, '/nomina/comprobante')).toBe('/nomina');
	expect(findCurrentHref(menu, '/pedidos')).toBe('/pedidos');
	expect(findCurrentHref(menu, '/pedidos/9')).toBe('/pedidos');
	expect(findCurrentHref(menu, '/cotizaciones/4')).toBe('/cotizaciones');
	expect(findCurrentHref(menu, '/productos/12')).toBe('/productos');
	expect(findCurrentHref(menu, '/personal/7')).toBe('/personal');
	expect(findCurrentHref(menu, '/')).toBeUndefined();
	expect(findCurrentHref(getMenu(['SALES']), '/caja')).toBeUndefined();
});

test('the bar is Despachos · Horas for every login; a slot nobody opens goes', () => {
	const slots = (roles: Parameters<typeof getMenu>[0]) =>
		getBarSlots(getMenu(roles)).map(({ label, href }) => `${label} ${href}`);
	expect(slots(['ADMIN'])).toEqual(['Despachos /despachos', 'Horas /horas']);
	expect(slots(['WAREHOUSE'])).toEqual(slots(['ADMIN']));
	expect(slots(['SALES'])).toEqual(slots(['ADMIN']));
	expect(slots([])).toEqual(['Despachos /despachos', 'Horas /horas']);
});

test('a bar slot is current only on its own page: Confirmar conteo and Planilla horas mark «Más»', () => {
	const menu = getMenu(['ADMIN']);
	const currentSlot = (pathname: string) =>
		getBarSlots(menu).find(({ href }) => href === findCurrentHref(menu, pathname))?.label;
	expect(currentSlot('/inventario')).toBeUndefined();
	expect(currentSlot('/horas/empleado')).toBe('Horas');
	expect(currentSlot('/inventario/revisar')).toBeUndefined();
	expect(currentSlot('/horas/equipo')).toBeUndefined();
	expect(currentSlot('/contactos')).toBeUndefined();
});

test("the «Más» sheet opens on the current parent's list, or on the first list", () => {
	const menu = getMenu(['ADMIN']);
	expect(findSheetParent(menu, findCurrentHref(menu, '/caja/registrar'))?.label).toBe(
		'Pagos/Efectivo'
	);
	expect(findSheetParent(menu, findCurrentHref(menu, '/productos/12'))?.label).toBe(
		'Productos/Inventario'
	);
	expect(findSheetParent(menu, findCurrentHref(menu, '/contactos'))).toBeUndefined();
	expect(findSheetParent(menu, findCurrentHref(menu, '/caja'))?.label).toBe('Reportes');
	// A section outside the login's roles has no current page.
	expect(findSheetParent(menu, undefined)).toBeUndefined();
});

test('a parent with one page the login opens is a plain row to that page', () => {
	const personal = (roles: Parameters<typeof getMenu>[0]) =>
		getMenu(roles).find(({ label }) => 'Nómina' === label) as MenuEntry;
	expect(hasSheetList(personal(['ADMIN']))).toBe(true);
	expect(hasSheetList(personal([]))).toBe(false);
	expect(personal([]).href).toBe('/horas');
});

test("a parent's own page lists under its own label, or else under the parent's", () => {
	const pages = (roles: Parameters<typeof getMenu>[0], parent: string) =>
		getParentPages(getMenu(roles).find(({ label }) => parent === label) as MenuEntry).map(
			({ label, href }) => `${label} ${href}`
		);
	expect(pages(['ADMIN'], 'Pedidos')).toEqual(['Pedidos /pedidos', 'Cotizaciones /cotizaciones']);
	expect(pages(['ADMIN'], 'Productos/Inventario')).toEqual([
		'Productos /productos',
		'Nuevo conteo /inventario',
		'Confirmar conteo /inventario/revisar'
	]);
	expect(pages(['ADMIN'], 'Nómina')).toEqual([
		'Personal /personal',
		'Nómina /nomina',
		'Horas /horas',
		'Logins /logins'
	]);
	expect(pages(['DRIVER'], 'Productos/Inventario')).toEqual(['Nuevo conteo /inventario']);
});

test('the no-permission screen is titled by the menu page that holds the path', () => {
	expect(findPageLabel('/personal')).toBe('Personal');
	expect(findPageLabel('/personal/7')).toBe('Personal');
	expect(findPageLabel('/productos')).toBe('Productos');
	expect(findPageLabel('/pedidos/3')).toBe('Pedidos');
	expect(findPageLabel('/cotizaciones')).toBe('Cotizaciones');
	expect(findPageLabel('/caja/registrar')).toBe('Movimiento');
	expect(findPageLabel('/horas/equipo')).toBe('Planilla horas');
	expect(findPageLabel('/configuracion/nomina')).toBe('Nómina');
	expect(findPageLabel('/')).toBeUndefined();
});

test('the pagination shows the first, the last and the neighbors of the current page', () => {
	expect(getPageNumbers(1, 1)).toEqual([1]);
	expect(getPageNumbers(2, 2)).toEqual([1, 2]);
	expect(getPageNumbers(1, 8)).toEqual([1, 2, null, 8]);
	expect(getPageNumbers(5, 8)).toEqual([1, null, 4, 5, 6, 7, 8]);
	expect(getPageNumbers(4, 8)).toEqual([1, 2, 3, 4, 5, null, 8]);
	expect(getPageNumbers(8, 8)).toEqual([1, null, 7, 8]);
});

test('«Efectivo por entregar» is for drivers and Sales reps, never for managers, admins or the warehouse', () => {
	const hasTab = (roles: Parameters<typeof getMenu>[0]) =>
		getMenu(roles).some(
			({ label, href }) => 'Efectivo por entregar' === label && '/efectivo' === href
		);
	expect(hasTab(['DRIVER'])).toBe(true);
	expect(hasTab(['SALES'])).toBe(true);
	expect(hasTab(['WAREHOUSE', 'DRIVER'])).toBe(true);
	expect(hasTab(['WAREHOUSE'])).toBe(false);
	expect(hasTab(['MANAGER'])).toBe(false);
	expect(hasTab(['ADMIN'])).toBe(false);
	expect(hasTab(['SALES', 'MANAGER'])).toBe(false);
	expect(hasTab(['ADMIN', 'DRIVER'])).toBe(false);
	expect(findPageLabel('/efectivo')).toBe('Efectivo por entregar');
});

test("«Entrega de efectivo» is in Pagos/Efectivo's menu for managers and admins only", () => {
	const hasHandovers = (roles: Parameters<typeof getMenu>[0]) =>
		getMenu(roles)
			.flatMap(({ children }) => children)
			.some(({ label, href }) => 'Entrega de efectivo' === label && '/entrega-efectivo' === href);
	expect(hasHandovers(['ADMIN'])).toBe(true);
	expect(hasHandovers(['MANAGER'])).toBe(true);
	expect(hasHandovers(['SALES', 'MANAGER'])).toBe(true);
	expect(hasHandovers(['SALES'])).toBe(false);
	expect(hasHandovers(['DRIVER'])).toBe(false);
	expect(hasHandovers(['WAREHOUSE'])).toBe(false);
	expect(findPageLabel('/entrega-efectivo/registrar')).toBe('Entrega de efectivo');
	expect(findPageLabel('/entrega-efectivo/7')).toBe('Entrega de efectivo');
	expect(findPageLabel('/caja')).toBe('Movimientos caja');
	expect(findPageLabel('/reportes/auditoria')).toBe('Auditoría');
	expect(findPageLabel('/reportes/perdidas-y-ganancias')).toBe('Pérdidas y ganancias');
	expect(findPageLabel('/reportes/subalquiler')).toBe('Subalquiler');
});

test('Reportes › «Entregas de efectivo» is for managers and admins only', () => {
	const hasReport = (roles: Parameters<typeof getMenu>[0]) =>
		getMenu(roles)
			.filter(({ label }) => 'Reportes' === label)
			.flatMap(({ children }) => children)
			.some(
				({ label, href }) =>
					'Entregas de efectivo' === label && '/reportes/entrega-efectivo' === href
			);
	expect(hasReport(['ADMIN'])).toBe(true);
	expect(hasReport(['MANAGER'])).toBe(true);
	expect(hasReport(['SALES', 'MANAGER'])).toBe(true);
	expect(hasReport(['SALES'])).toBe(false);
	expect(hasReport(['DRIVER'])).toBe(false);
	expect(hasReport(['WAREHOUSE'])).toBe(false);
	expect(findPageLabel('/reportes/entrega-efectivo')).toBe('Entregas de efectivo');
});
