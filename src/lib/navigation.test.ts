import { expect, test } from 'vitest';
import {
	findCurrentHref,
	findPageLabel,
	findCurrentParent,
	getBarSlots,
	getMenu,
	getPageNumbers,
	type MenuEntry
} from './navigation';

function outline(menu: MenuEntry[]): string[] {
	return menu.map(
		({ label, children }) => `${label}: ${children.map((child) => child.label).join(', ')}`
	);
}

test('ADMIN sees the whole tree, in its order, each parent with its icon', () => {
	const menu = getMenu(['ADMIN']);
	expect(outline(menu)).toEqual([
		'Operación: Despachos, Pedidos, Cotizaciones, Alistar (Prod por fecha)',
		'Productos/Inventario: Productos, Nuevo conteo, Confirmar conteo',
		'Pagos/Efectivo: Cuentas de cobro, Caja, Efectivo por entregar',
		'Nómina y Contactos: Personal, Nómina, Horas, Contactos',
		'Reportes: Planilla horas, Entregas de efectivo, Pérdidas y ganancias, Subalquiler, Auditoría',
		'Admin: Configuración, Nómina, Festivos, Editar ayuda, Términos, Etiquetas, Logins',
		'Ayuda: Ayuda'
	]);
	expect(menu.map(({ label, icon }) => `${label} ${icon}`)).toEqual([
		'Operación truck',
		'Productos/Inventario package',
		'Pagos/Efectivo wallet',
		'Nómina y Contactos users',
		'Reportes chart',
		'Admin settings',
		'Ayuda help'
	]);
});

test('every page sits under a parent, at the route it opens', () => {
	const pages = getMenu(['ADMIN']).flatMap(({ children }) =>
		children.map(({ label, href }) => `${label} ${href}`)
	);
	expect(pages).toEqual([
		'Despachos /despachos',
		'Pedidos /pedidos',
		'Cotizaciones /cotizaciones',
		'Alistar (Prod por fecha) /reportes/alistar',
		'Productos /productos',
		'Nuevo conteo /inventario',
		'Confirmar conteo /inventario/revisar',
		'Cuentas de cobro /cuentas-de-cobro',
		'Caja /caja',
		'Efectivo por entregar /efectivo',
		'Personal /personal',
		'Nómina /nomina',
		'Horas /horas',
		'Contactos /contactos',
		'Planilla horas /horas/equipo',
		'Entregas de efectivo /reportes/efectivo',
		'Pérdidas y ganancias /reportes/perdidas-y-ganancias',
		'Subalquiler /reportes/subalquiler',
		'Auditoría /reportes/auditoria',
		'Configuración /configuracion',
		'Nómina /configuracion/nomina',
		'Festivos /configuracion/festivos',
		'Editar ayuda /configuracion/ayuda',
		'Términos /configuracion/terminos',
		'Etiquetas /configuracion/etiquetas',
		'Logins /logins',
		'Ayuda /ayuda'
	]);
});

test('each role sees only what it opens; a parent with nothing to open is hidden', () => {
	expect(outline(getMenu(['MANAGER']))).toContain(
		'Nómina y Contactos: Personal, Nómina, Horas, Contactos'
	);
	expect(outline(getMenu(['MANAGER']))).toContain(
		'Admin: Configuración, Nómina, Festivos, Editar ayuda, Términos, Etiquetas'
	);
	expect(outline(getMenu(['SALES']))).toEqual([
		'Operación: Despachos, Pedidos, Cotizaciones, Alistar (Prod por fecha)',
		'Productos/Inventario: Productos',
		'Pagos/Efectivo: Cuentas de cobro, Caja, Efectivo por entregar',
		'Nómina y Contactos: Horas, Contactos',
		'Reportes: Subalquiler',
		'Ayuda: Ayuda'
	]);
	expect(outline(getMenu(['WAREHOUSE']))).toEqual([
		'Operación: Despachos, Alistar (Prod por fecha)',
		'Productos/Inventario: Nuevo conteo',
		'Nómina y Contactos: Horas',
		'Ayuda: Ayuda'
	]);
	expect(outline(getMenu(['DRIVER']))).toEqual([
		'Operación: Despachos, Alistar (Prod por fecha)',
		'Productos/Inventario: Nuevo conteo',
		'Pagos/Efectivo: Efectivo por entregar',
		'Nómina y Contactos: Horas',
		'Ayuda: Ayuda'
	]);
	expect(outline(getMenu([]))).toEqual([
		'Operación: Despachos',
		'Nómina y Contactos: Horas',
		'Ayuda: Ayuda'
	]);
	expect(outline(getMenu(['SALES', 'WAREHOUSE']))).toContain(
		'Productos/Inventario: Productos, Nuevo conteo'
	);
});

test('every parent only opens and closes, even with a single page: none is a link', () => {
	for (const roles of [['ADMIN'], ['SALES'], ['WAREHOUSE'], ['DRIVER'], []] as const) {
		for (const parent of getMenu(roles)) {
			expect(Object.keys(parent).sort()).toEqual(['children', 'icon', 'label']);
			expect(parent.children.length).toBeGreaterThan(0);
		}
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
	expect(parentOf('/pedidos')).toBe('Operación');
	expect(parentOf('/reportes/alistar')).toBe('Operación');
	expect(parentOf('/personal/7')).toBe('Nómina y Contactos');
	expect(parentOf('/configuracion/nomina')).toBe('Admin');
	expect(parentOf('/logins/3')).toBe('Admin');
	expect(parentOf('/caja')).toBe('Pagos/Efectivo');
	expect(parentOf('/horas/equipo')).toBe('Reportes');
	expect(parentOf('/contactos')).toBe('Nómina y Contactos');
	expect(parentOf('/despachos/4')).toBe('Operación');
	expect(parentOf('/ayuda')).toBe('Ayuda');
	expect(parentOf('/')).toBeUndefined();
	expect(findCurrentParent(menu, undefined)).toBeUndefined();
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
	expect(findPageLabel('/configuracion/ayuda')).toBe('Editar ayuda');
	expect(findPageLabel('/configuracion')).toBe('Configuración');
	expect(findPageLabel('/contactos')).toBe('Contactos');
	expect(findPageLabel('/logins/2')).toBe('Logins');
	expect(findPageLabel('/despachos')).toBe('Despachos');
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
