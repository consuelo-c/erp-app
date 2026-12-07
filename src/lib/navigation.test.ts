import { expect, test } from 'vitest';
import {
	findCurrentHref,
	findPageLabel,
	findCurrentParent,
	getBarSlots,
	getMenu,
	getParentPages,
	getPageNumbers,
	isAccordionParent,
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
		'Pagos/Efectivo: Cuentas de cobro, Caja, Efectivo por entregar',
		'Nómina: Nómina, Horas, Logins',
		'Reportes: Planilla horas, Entregas de efectivo, Pérdidas y ganancias, Subalquiler, Alistar (Prod por fecha), Auditoría',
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
		'Pagos/Efectivo: Cuentas de cobro, Caja, Efectivo por entregar',
		'Nómina: Horas',
		'Reportes: Subalquiler, Alistar (Prod por fecha)',
		'Ayuda'
	]);
	expect(outline(getMenu(['WAREHOUSE']))).toEqual([
		'Despachos',
		'Productos/Inventario: Nuevo conteo',
		'Nómina: Horas',
		'Reportes: Alistar (Prod por fecha)',
		'Ayuda'
	]);
	expect(outline(getMenu(['DRIVER']))).toEqual([
		'Despachos',
		'Productos/Inventario: Nuevo conteo',
		'Pagos/Efectivo: Efectivo por entregar',
		'Nómina: Horas',
		'Reportes: Alistar (Prod por fecha)',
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

test('Reportes opens on Alistar for the warehouse and the driver, its only page for them', () => {
	for (const role of ['WAREHOUSE', 'DRIVER'] as const) {
		expect(getMenu([role]).find(({ label }) => 'Reportes' === label)?.href).toBe(
			'/reportes/alistar'
		);
	}
});

test('the most specific path is the current page', () => {
	const menu = getMenu(['ADMIN']);
	expect(findCurrentHref(menu, '/horas/equipo')).toBe('/horas/equipo');
	expect(findCurrentHref(menu, '/horas/empleado')).toBe('/horas');
	expect(findCurrentHref(menu, '/caja/registrar')).toBe('/caja');
	expect(findCurrentHref(menu, '/caja/7')).toBe('/caja');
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
	expect(findCurrentHref(getMenu(['SALES']), '/caja')).toBe('/caja');
	expect(findCurrentHref(getMenu(['DRIVER']), '/caja')).toBeUndefined();
});

test('the bar is Despachos · Horas · Alistar · Efectivo; a slot the login cannot open goes', () => {
	const slots = (roles: Parameters<typeof getMenu>[0]) =>
		getBarSlots(getMenu(roles)).map(({ label, href }) => `${label} ${href}`);
	expect(slots(['ADMIN'])).toEqual([
		'Despachos /despachos',
		'Horas /horas',
		'Alistar /reportes/alistar',
		'Efectivo /efectivo'
	]);
	for (const role of ['MANAGER', 'SALES', 'DRIVER'] as const) {
		expect(slots([role])).toEqual(slots(['ADMIN']));
	}
	expect(slots(['WAREHOUSE'])).toEqual([
		'Despachos /despachos',
		'Horas /horas',
		'Alistar /reportes/alistar'
	]);
	expect(slots(['WAREHOUSE', 'DRIVER'])).toEqual(slots(['ADMIN']));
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

test('the parent holding the current page is the one whose pages list it', () => {
	const menu = getMenu(['ADMIN']);
	const parentOf = (pathname: string) =>
		findCurrentParent(menu, findCurrentHref(menu, pathname))?.label;
	expect(parentOf('/caja/registrar')).toBe('Pagos/Efectivo');
	expect(parentOf('/productos/12')).toBe('Productos/Inventario');
	expect(parentOf('/pedidos')).toBe('Pedidos');
	expect(parentOf('/personal/7')).toBe('Nómina');
	expect(parentOf('/configuracion/nomina')).toBe('Configuración');
	expect(parentOf('/caja')).toBe('Pagos/Efectivo');
	expect(parentOf('/horas/equipo')).toBe('Reportes');
	expect(parentOf('/contactos')).toBe('Contactos');
	expect(parentOf('/despachos/4')).toBe('Despachos');
	expect(parentOf('/')).toBeUndefined();
	// A section outside the login's roles has no current page.
	expect(findCurrentParent(menu, undefined)).toBeUndefined();
});

test('a parent with more than one page opens and closes; one with a single page is a direct link', () => {
	const kinds = (roles: Parameters<typeof getMenu>[0]) =>
		getMenu(roles).map(
			(parent) => `${parent.label} ${isAccordionParent(parent) ? 'opens' : parent.href}`
		);
	expect(kinds(['ADMIN'])).toEqual([
		'Despachos /despachos',
		'Pedidos opens',
		'Productos/Inventario opens',
		'Contactos /contactos',
		'Pagos/Efectivo opens',
		'Nómina opens',
		'Reportes opens',
		'Configuración opens',
		'Ayuda /ayuda'
	]);
	expect(kinds(['DRIVER'])).toEqual([
		'Despachos /despachos',
		'Productos/Inventario /inventario',
		'Pagos/Efectivo /efectivo',
		'Nómina /horas',
		'Reportes /reportes/alistar',
		'Ayuda /ayuda'
	]);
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
	expect(findPageLabel('/caja/registrar')).toBe('Caja');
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

test('Pagos/Efectivo › «Efectivo por entregar» is for every role but the warehouse, with no top-level entry of its own', () => {
	const hasTable = (roles: Parameters<typeof getMenu>[0]) =>
		getMenu(roles)
			.filter(({ label }) => 'Pagos/Efectivo' === label)
			.flatMap(({ children }) => children)
			.some(({ label, href }) => 'Efectivo por entregar' === label && '/efectivo' === href);
	expect(hasTable(['ADMIN'])).toBe(true);
	expect(hasTable(['MANAGER'])).toBe(true);
	expect(hasTable(['SALES'])).toBe(true);
	expect(hasTable(['DRIVER'])).toBe(true);
	expect(hasTable(['WAREHOUSE', 'DRIVER'])).toBe(true);
	expect(hasTable(['WAREHOUSE'])).toBe(false);
	for (const roles of [['ADMIN'], ['MANAGER'], ['SALES'], ['DRIVER'], ['WAREHOUSE']] as const) {
		expect(getMenu(roles).map(({ label }) => label)).not.toContain('Efectivo por entregar');
	}
	const driver = getMenu(['DRIVER']);
	expect(driver.find(({ label }) => 'Pagos/Efectivo' === label)?.href).toBe('/efectivo');
	expect(findPageLabel('/efectivo')).toBe('Efectivo por entregar');
	expect(findPageLabel('/efectivo/7')).toBe('Efectivo por entregar');
	expect(findPageLabel('/caja')).toBe('Caja');
	expect(findPageLabel('/reportes/auditoria')).toBe('Auditoría');
	expect(findPageLabel('/reportes/perdidas-y-ganancias')).toBe('Pérdidas y ganancias');
	expect(findPageLabel('/reportes/subalquiler')).toBe('Subalquiler');
});

test('Reportes › «Entregas de efectivo» is for managers and admins only', () => {
	const hasReport = (roles: Parameters<typeof getMenu>[0]) =>
		getMenu(roles)
			.filter(({ label }) => 'Reportes' === label)
			.flatMap(({ children }) => children)
			.some(({ label, href }) => 'Entregas de efectivo' === label && '/reportes/efectivo' === href);
	expect(hasReport(['ADMIN'])).toBe(true);
	expect(hasReport(['MANAGER'])).toBe(true);
	expect(hasReport(['SALES', 'MANAGER'])).toBe(true);
	expect(hasReport(['SALES'])).toBe(false);
	expect(hasReport(['DRIVER'])).toBe(false);
	expect(hasReport(['WAREHOUSE'])).toBe(false);
	expect(findPageLabel('/reportes/efectivo')).toBe('Entregas de efectivo');
});
