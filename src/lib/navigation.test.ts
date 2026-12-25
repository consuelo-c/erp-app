import { expect, test } from 'vitest';
import {
	findCurrentHref,
	findPageLabel,
	findCurrentParent,
	findSection,
	getBarSlots,
	getMenu,
	getPageNumbers,
	getSafeVolver,
	readVolver,
	volverSearch,
	withVolver,
	type MenuEntry
} from './navigation';

function outline(menu: MenuEntry[]): string[] {
	return menu.map(({ label, children }) => {
		let subheading: string | undefined;
		const pages = children.map((child) => {
			const heading = child.subheading !== subheading ? `[${child.subheading}] ` : '';
			subheading = child.subheading;
			return `${heading}${child.label}`;
		});
		return `${label}: ${pages.join(', ')}`;
	});
}

test('ADMIN sees the whole tree, in its order, each parent with its icon', () => {
	const menu = getMenu(['ADMIN']);
	expect(outline(menu)).toEqual([
		'Operación: Despachos, Pedidos, Cotizaciones, Alistar',
		'Inventario: Productos, Conteos',
		'Dinero: Cuentas de cobro, Caja, Efectivo por entregar, Entregas de efectivo',
		'Horas: Mi semana, Por empleado, Equipo',
		'Personas: Personal, Nómina, Contactos',
		'Reportes: Pérdidas y ganancias, Subalquiler, Auditoría',
		'Configuración: Empresa, Numeración, Términos, Pagos Bre-B, Etiquetas, Editar ayuda, Logins, [Nómina] Parámetros de nómina, Festivos, Temporada de vacaciones'
	]);
	expect(menu.map(({ label, icon }) => `${label} ${icon}`)).toEqual([
		'Operación truck',
		'Inventario package',
		'Dinero wallet',
		'Horas clock',
		'Personas users',
		'Reportes chart',
		'Configuración settings'
	]);
});

test('every page sits under a parent, at the route it opens; Ayuda is not in the tree', () => {
	const pages = getMenu(['ADMIN']).flatMap(({ children }) =>
		children.map(({ label, href }) => `${label} ${href}`)
	);
	expect(pages).toEqual([
		'Despachos /despachos',
		'Pedidos /pedidos',
		'Cotizaciones /cotizaciones',
		'Alistar /alistar',
		'Productos /productos',
		'Conteos /inventario',
		'Cuentas de cobro /cuentas-de-cobro',
		'Caja /caja',
		'Efectivo por entregar /efectivo',
		'Entregas de efectivo /entregas-de-efectivo',
		'Mi semana /horas',
		'Por empleado /horas/empleado',
		'Equipo /horas/equipo',
		'Personal /personal',
		'Nómina /nomina',
		'Contactos /contactos',
		'Pérdidas y ganancias /reportes/perdidas-y-ganancias',
		'Subalquiler /reportes/subalquiler',
		'Auditoría /reportes/auditoria',
		'Empresa /configuracion',
		'Numeración /configuracion/numeracion',
		'Términos /configuracion/terminos',
		'Pagos Bre-B /configuracion/bre-b',
		'Etiquetas /configuracion/etiquetas',
		'Editar ayuda /configuracion/ayuda',
		'Logins /logins',
		'Parámetros de nómina /configuracion/nomina',
		'Festivos /configuracion/festivos',
		'Temporada de vacaciones /configuracion/temporada'
	]);
});

test('each role sees only what it opens; a parent or subheading with nothing to open is hidden', () => {
	expect(outline(getMenu(['MANAGER']))).toContain(
		'Configuración: Empresa, Términos, Pagos Bre-B, Etiquetas, Editar ayuda, [Nómina] Parámetros de nómina, Festivos, Temporada de vacaciones'
	);
	expect(outline(getMenu(['SALES']))).toEqual([
		'Operación: Despachos, Pedidos, Cotizaciones, Alistar',
		'Inventario: Productos, Conteos',
		'Dinero: Cuentas de cobro, Caja, Efectivo por entregar',
		'Horas: Mi semana',
		'Personas: Contactos',
		'Reportes: Subalquiler'
	]);
	expect(outline(getMenu(['WAREHOUSE']))).toEqual([
		'Operación: Despachos, Alistar',
		'Inventario: Conteos',
		'Horas: Mi semana'
	]);
	expect(outline(getMenu(['DRIVER']))).toEqual([
		'Operación: Despachos, Alistar',
		'Inventario: Conteos',
		'Dinero: Efectivo por entregar',
		'Horas: Mi semana'
	]);
	expect(outline(getMenu([]))).toEqual(['Operación: Despachos', 'Horas: Mi semana']);
	expect(outline(getMenu(['SALES', 'WAREHOUSE']))).toContain('Inventario: Productos, Conteos');
	const subheadings = (roles: Parameters<typeof getMenu>[0]) =>
		getMenu(roles)
			.flatMap(({ children }) => children)
			.filter(({ subheading }) => undefined !== subheading);
	expect(subheadings(['SALES'])).toEqual([]);
	expect(subheadings(['ADMIN'])).toHaveLength(3);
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
	expect(findCurrentHref(menu, '/horas/empleado')).toBe('/horas/empleado');
	expect(findCurrentHref(menu, '/horas/empleado/7')).toBe('/horas/empleado');
	expect(findCurrentHref(menu, '/horas/2026-W10')).toBe('/horas');
	expect(findCurrentHref(menu, '/caja/registrar')).toBe('/caja');
	expect(findCurrentHref(menu, '/caja/7')).toBe('/caja');
	expect(findCurrentHref(menu, '/inventario/3')).toBe('/inventario');
	expect(findCurrentHref(menu, '/configuracion')).toBe('/configuracion');
	expect(findCurrentHref(menu, '/configuracion/nomina')).toBe('/configuracion/nomina');
	expect(findCurrentHref(menu, '/nomina/7/comprobante')).toBe('/nomina');
	expect(findCurrentHref(menu, '/pedidos/9')).toBe('/pedidos');
	expect(findCurrentHref(menu, '/alistar')).toBe('/alistar');
	expect(findCurrentHref(menu, '/entregas-de-efectivo')).toBe('/entregas-de-efectivo');
	expect(findCurrentHref(menu, '/efectivo/7')).toBe('/efectivo');
	expect(findCurrentHref(menu, '/')).toBeUndefined();
	expect(findCurrentHref(menu, '/ayuda')).toBeUndefined();
	expect(findCurrentHref(getMenu(['SALES']), '/caja')).toBe('/caja');
	expect(findCurrentHref(getMenu(['DRIVER']), '/caja')).toBeUndefined();
});

test('the bar is one order for everyone, the first 4 the login can open', () => {
	const slots = (roles: Parameters<typeof getMenu>[0]) =>
		getBarSlots(getMenu(roles)).map(({ label, href }) => `${label} ${href}`);
	const fieldBar = [
		'Despachos /despachos',
		'Alistar /alistar',
		'Efectivo /efectivo',
		'Horas /horas'
	];
	for (const role of ['ADMIN', 'MANAGER', 'SALES', 'DRIVER'] as const) {
		expect(slots([role])).toEqual(fieldBar);
	}
	expect(slots(['WAREHOUSE'])).toEqual([
		'Despachos /despachos',
		'Alistar /alistar',
		'Horas /horas',
		'Conteos /inventario'
	]);
	expect(slots(['WAREHOUSE', 'DRIVER'])).toEqual(fieldBar);
	expect(slots([])).toEqual(['Despachos /despachos', 'Horas /horas']);
	expect(getBarSlots(getMenu(['ADMIN'])).map(({ icon }) => icon)).toEqual([
		'truck',
		'clipboard-list',
		'wallet',
		'clock'
	]);
});

test('a bar slot is current only on its own page: Equipo, and Conteos off the warehouse, mark «Más»', () => {
	const currentSlot = (roles: Parameters<typeof getMenu>[0], pathname: string) => {
		const menu = getMenu(roles);
		return getBarSlots(menu).find(({ href }) => href === findCurrentHref(menu, pathname))?.label;
	};
	expect(currentSlot(['ADMIN'], '/inventario')).toBeUndefined();
	expect(currentSlot(['WAREHOUSE'], '/inventario')).toBe('Conteos');
	expect(currentSlot(['ADMIN'], '/horas')).toBe('Horas');
	expect(currentSlot(['ADMIN'], '/horas/equipo')).toBeUndefined();
	expect(currentSlot(['ADMIN'], '/contactos')).toBeUndefined();
});

test('the parent holding the current page is the one whose pages list it', () => {
	const menu = getMenu(['ADMIN']);
	const parentOf = (pathname: string) =>
		findCurrentParent(menu, findCurrentHref(menu, pathname))?.label;
	expect(parentOf('/caja/registrar')).toBe('Dinero');
	expect(parentOf('/entregas-de-efectivo')).toBe('Dinero');
	expect(parentOf('/productos/12')).toBe('Inventario');
	expect(parentOf('/pedidos')).toBe('Operación');
	expect(parentOf('/alistar')).toBe('Operación');
	expect(parentOf('/personal/7')).toBe('Personas');
	expect(parentOf('/configuracion/nomina')).toBe('Configuración');
	expect(parentOf('/logins/3')).toBe('Configuración');
	expect(parentOf('/horas/equipo')).toBe('Horas');
	expect(parentOf('/horas')).toBe('Horas');
	expect(parentOf('/despachos/4')).toBe('Operación');
	expect(parentOf('/')).toBeUndefined();
	expect(findCurrentParent(menu, undefined)).toBeUndefined();
});

test('the no-permission screen is titled by the menu page that holds the path', () => {
	expect(findPageLabel('/personal/7')).toBe('Personal');
	expect(findPageLabel('/pedidos/3')).toBe('Pedidos');
	expect(findPageLabel('/caja/registrar')).toBe('Caja');
	expect(findPageLabel('/horas')).toBe('Mi semana');
	expect(findPageLabel('/horas/empleado')).toBe('Por empleado');
	expect(findPageLabel('/horas/equipo')).toBe('Equipo');
	expect(findPageLabel('/configuracion/nomina')).toBe('Parámetros de nómina');
	expect(findPageLabel('/configuracion/ayuda')).toBe('Editar ayuda');
	expect(findPageLabel('/configuracion')).toBe('Empresa');
	expect(findPageLabel('/alistar')).toBe('Alistar');
	expect(findPageLabel('/entregas-de-efectivo')).toBe('Entregas de efectivo');
	expect(findPageLabel('/efectivo/7')).toBe('Efectivo por entregar');
	expect(findPageLabel('/reportes/auditoria')).toBe('Auditoría');
	expect(findPageLabel('/logins/2')).toBe('Logins');
	expect(findPageLabel('/')).toBeUndefined();
});

test('the section of a path is the menu page that holds it, or Despachos', () => {
	expect(findSection('/pedidos/12/historial')).toEqual({ label: 'Pedidos', href: '/pedidos' });
	expect(findSection('/horas/equipo/2026-W10')).toEqual({ label: 'Equipo', href: '/horas/equipo' });
	expect(findSection('/alistar')).toEqual({ label: 'Alistar', href: '/alistar' });
	expect(findSection('/ayuda')).toEqual({ label: 'Despachos', href: '/despachos' });
	expect(findSection('/')).toEqual({ label: 'Despachos', href: '/despachos' });
	expect(findSection('/no-existe')).toEqual({ label: 'Despachos', href: '/despachos' });
});

test('volver is kept only as a same-app path, with its search; else the fixed parent', () => {
	expect(getSafeVolver('/caja/7?mes=2026-10', '/pedidos')).toBe('/caja/7?mes=2026-10');
	expect(getSafeVolver('/pedidos', '/despachos')).toBe('/pedidos');
	expect(getSafeVolver('//evil.com/x', '/pedidos')).toBe('/pedidos');
	expect(getSafeVolver('https://evil.com', '/pedidos')).toBe('/pedidos');
	expect(getSafeVolver('javascript:alert(1)', '/pedidos')).toBe('/pedidos');
	expect(getSafeVolver('/\\evil.com', '/pedidos')).toBe('/pedidos');
	expect(getSafeVolver('', '/pedidos')).toBe('/pedidos');
	expect(getSafeVolver(null, '/pedidos')).toBe('/pedidos');
	expect(getSafeVolver(undefined, '/pedidos')).toBe('/pedidos');
});

test('the pagination shows the first, the last and the neighbors of the current page', () => {
	expect(getPageNumbers(1, 1)).toEqual([1]);
	expect(getPageNumbers(2, 2)).toEqual([1, 2]);
	expect(getPageNumbers(1, 8)).toEqual([1, 2, null, 8]);
	expect(getPageNumbers(5, 8)).toEqual([1, null, 4, 5, 6, 7, 8]);
	expect(getPageNumbers(4, 8)).toEqual([1, 2, 3, 4, 5, null, 8]);
	expect(getPageNumbers(8, 8)).toEqual([1, null, 7, 8]);
});

test('withVolver adds the current path and search, without the one-time notices', () => {
	const current = { pathname: '/despachos/5', search: '?q=mesa&pago=9&aviso=editado' };
	expect(withVolver('/pedidos/5', current)).toBe('/pedidos/5?volver=%2Fdespachos%2F5%3Fq%3Dmesa');
	expect(withVolver('/pedidos/5?x=1', { pathname: '/caja', search: '' })).toBe(
		'/pedidos/5?x=1&volver=%2Fcaja'
	);
	expect(
		getSafeVolver(new URLSearchParams(withVolver('/p', current).split('?')[1]).get('volver'), '/')
	).toBe('/despachos/5?q=mesa');
});

test('volver leaves out the restored marker: going back to a list does not bring its chip back', () => {
	expect(volverSearch({ pathname: '/pedidos', search: '?texto=luz&restaurado=' })).toBe(
		'?volver=%2Fpedidos%3Ftexto%3Dluz'
	);
});

test('readVolver reads the safe volver of a url, else the fallback', () => {
	expect(readVolver(new URL('https://x.test/p?volver=%2Fcaja'), '/pedidos')).toBe('/caja');
	expect(readVolver(new URL('https://x.test/p?volver=%2F%2Fevil.com'), '/pedidos')).toBe(
		'/pedidos'
	);
	expect(readVolver(new URL('https://x.test/p'), '/pedidos')).toBe('/pedidos');
});
