import type { ComponentProps } from 'svelte';
import { resolve } from '$app/paths';
import type Icon from '#lib/components/Icon.svelte';
import { holdsAnyRole, POLICIES, type Policy, type Role } from '#lib/roles.ts';

type IconName = ComponentProps<typeof Icon>['name'];

type MenuPage = {
	label: string;
	href: string;
	policy?: Policy;
	subheading?: string;
};

type MenuParent = {
	label: string;
	icon: IconName;
	children: MenuPage[];
};

type MenuPageLink = { label: string; href: string; subheading?: string };

export type MenuEntry = {
	label: string;
	icon: IconName;
	children: MenuPageLink[];
};

const DESPACHOS = resolve('/(app)/despachos');
const DESPACHOS_LABEL = 'Despachos';
const PAYROLL_SUBHEADING = 'Nómina';

const MENU: MenuParent[] = [
	{
		label: 'Operación',
		icon: 'truck',
		children: [
			{ label: DESPACHOS_LABEL, href: DESPACHOS },
			{ label: 'Pedidos', href: resolve('/(app)/pedidos'), policy: 'orders' },
			{ label: 'Cotizaciones', href: resolve('/(app)/cotizaciones'), policy: 'quotes' },
			{ label: 'Alistar', href: resolve('/(app)/alistar'), policy: 'productsToReady' }
		]
	},
	{
		label: 'Inventario',
		icon: 'package',
		children: [
			{ label: 'Productos', href: resolve('/(app)/productos'), policy: 'products' },
			{ label: 'Conteos', href: resolve('/(app)/inventario'), policy: 'inventoryCount' }
		]
	},
	{
		label: 'Dinero',
		icon: 'wallet',
		children: [
			{
				label: 'Cuentas de cobro',
				href: resolve('/(app)/cuentas-de-cobro'),
				policy: 'receivables'
			},
			{ label: 'Caja', href: resolve('/(app)/caja'), policy: 'readsCashBook' },
			{ label: 'Efectivo por entregar', href: resolve('/(app)/efectivo'), policy: 'readsCashTab' },
			{
				label: 'Entregas de efectivo',
				href: resolve('/(app)/entregas-de-efectivo'),
				policy: 'managesCash'
			}
		]
	},
	{
		label: 'Horas',
		icon: 'clock',
		children: [
			{ label: 'Mi semana', href: resolve('/(app)/horas') },
			{
				label: 'Por empleado',
				href: resolve('/(app)/horas/empleado'),
				policy: 'everyonesHours'
			},
			{ label: 'Equipo', href: resolve('/(app)/horas/equipo'), policy: 'everyonesHours' }
		]
	},
	{
		label: 'Personas',
		icon: 'users',
		children: [
			{ label: 'Personal', href: resolve('/(app)/personal'), policy: 'employees' },
			{ label: 'Nómina', href: resolve('/(app)/nomina'), policy: 'payroll' },
			{ label: 'Contactos', href: resolve('/(app)/contactos'), policy: 'contacts' }
		]
	},
	{
		label: 'Reportes',
		icon: 'chart',
		children: [
			{
				label: 'Pérdidas y ganancias',
				href: resolve('/(app)/reportes/perdidas-y-ganancias'),
				policy: 'reports'
			},
			{
				label: 'Subalquiler',
				href: resolve('/(app)/reportes/subalquiler'),
				policy: 'subrental'
			},
			{ label: 'Auditoría', href: resolve('/(app)/reportes/auditoria'), policy: 'reports' }
		]
	},
	{
		label: 'Configuración',
		icon: 'settings',
		children: [
			{ label: 'Empresa', href: resolve('/(app)/configuracion'), policy: 'settings' },
			{
				label: 'Numeración',
				href: resolve('/(app)/configuracion/numeracion'),
				policy: 'numbering'
			},
			{ label: 'Términos', href: resolve('/(app)/configuracion/terminos'), policy: 'settings' },
			{ label: 'Pagos Bre-B', href: resolve('/(app)/configuracion/bre-b'), policy: 'settings' },
			{
				label: 'Etiquetas',
				href: resolve('/(app)/configuracion/etiquetas'),
				policy: 'contactLabels'
			},
			{ label: 'Editar ayuda', href: resolve('/(app)/configuracion/ayuda'), policy: 'settings' },
			{ label: 'Logins', href: resolve('/(app)/logins'), policy: 'logins' },
			{
				label: 'Parámetros de nómina',
				href: resolve('/(app)/configuracion/nomina'),
				policy: 'settings',
				subheading: PAYROLL_SUBHEADING
			},
			{
				label: 'Festivos',
				href: resolve('/(app)/configuracion/festivos'),
				policy: 'settings',
				subheading: PAYROLL_SUBHEADING
			},
			{
				label: 'Temporada de vacaciones',
				href: resolve('/(app)/configuracion/temporada'),
				policy: 'settings',
				subheading: PAYROLL_SUBHEADING
			}
		]
	}
];

function canOpen(page: MenuPage, roles: readonly Role[]): boolean {
	return undefined === page.policy || holdsAnyRole(roles, POLICIES[page.policy]);
}

export function getMenu(roles: readonly Role[]): MenuEntry[] {
	return MENU.flatMap(({ label, icon, children }) => {
		const openChildren = children
			.filter((child) => canOpen(child, roles))
			.map(({ label, href, subheading }) =>
				undefined === subheading ? { label, href } : { label, href, subheading }
			);
		return 0 === openChildren.length ? [] : [{ label, icon, children: openChildren }];
	});
}

function findPageOf<Page extends { href: string }>(pages: Page[], pathname: string) {
	return pages
		.filter(({ href }) => pathname === href || pathname.startsWith(`${href}/`))
		.sort((first, second) => second.href.length - first.href.length)[0];
}

function getPages(menu: { children: MenuPageLink[] }[]): MenuPageLink[] {
	return menu.flatMap(({ children }) => children);
}

export function findCurrentHref(menu: MenuEntry[], pathname: string): string | undefined {
	return findPageOf(getPages(menu), pathname)?.href;
}

export function findPageLabel(pathname: string): string | undefined {
	return findPageOf(getPages(MENU), pathname)?.label;
}

export function holdsPage(parent: MenuEntry, pageHref: string | undefined): boolean {
	return parent.children.some(({ href }) => href === pageHref);
}

export function findCurrentParent(menu: MenuEntry[], currentHref: string | undefined) {
	return undefined === currentHref
		? undefined
		: menu.find((parent) => holdsPage(parent, currentHref));
}

export function findSection(pathname: string): { label: string; href: string } {
	const page = findPageOf(getPages(MENU), pathname);
	return { label: page?.label ?? DESPACHOS_LABEL, href: page?.href ?? DESPACHOS };
}

export function getSafeVolver(volver: string | null | undefined, fallback: string): string {
	const isAppPath =
		undefined !== volver &&
		null !== volver &&
		volver.startsWith('/') &&
		!volver.startsWith('//') &&
		!volver.includes('\\');
	return isAppPath ? volver : fallback;
}

type UrlLike = { searchParams: { get(name: string): string | null } };

export function readVolver(url: UrlLike, fallback: string): string {
	return getSafeVolver(url.searchParams.get('volver'), fallback);
}

export function carryVolver(href: string, url: UrlLike): string {
	const volver = readVolver(url, '');
	return '' === volver ? href : `${href}?${new URLSearchParams({ volver })}`;
}

export const ONE_TIME_PARAMS = ['aviso', 'guardado', 'pago', 'restaurado'];

function volverQuery(current: { pathname: string; search: string }): string {
	const kept = [...new URLSearchParams(current.search)].filter(
		([name]) => !ONE_TIME_PARAMS.includes(name)
	);
	const search = 0 === kept.length ? '' : `?${new URLSearchParams(kept)}`;
	return new URLSearchParams({ volver: `${current.pathname}${search}` }).toString();
}

export function volverSearch(current: { pathname: string; search: string }): string {
	return `?${volverQuery(current)}`;
}

export function withVolver(href: string, current: { pathname: string; search: string }): string {
	return `${href}${href.includes('?') ? '&' : '?'}${volverQuery(current)}`;
}

export function startsSubheading(page: MenuPageLink, previous: MenuPageLink | undefined): boolean {
	return undefined !== page.subheading && page.subheading !== previous?.subheading;
}

export type BarSlot = { label: string; icon: IconName; href: string };

const BAR: BarSlot[] = [
	{ label: DESPACHOS_LABEL, icon: 'truck', href: DESPACHOS },
	{ label: 'Alistar', icon: 'clipboard-list', href: resolve('/(app)/alistar') },
	{ label: 'Efectivo', icon: 'wallet', href: resolve('/(app)/efectivo') },
	{ label: 'Horas', icon: 'clock', href: resolve('/(app)/horas') },
	{ label: 'Conteos', icon: 'package', href: resolve('/(app)/inventario') },
	{ label: 'Pedidos', icon: 'clipboard', href: resolve('/(app)/pedidos') },
	{ label: 'Cotizaciones', icon: 'file', href: resolve('/(app)/cotizaciones') }
];

const BAR_SIZE = 4;

export function getBarSlots(menu: MenuEntry[]): BarSlot[] {
	const hrefs = new Set(getPages(menu).map(({ href }) => href));
	return BAR.filter(({ href }) => hrefs.has(href)).slice(0, BAR_SIZE);
}

export function getPageNumbers(current: number, count: number): (number | null)[] {
	const shown = [...new Set([1, current - 1, current, current + 1, count])]
		.filter((pageNumber) => 1 <= pageNumber && pageNumber <= count)
		.sort((first, second) => first - second);
	return shown.flatMap((pageNumber, index) => {
		const gap = pageNumber - (shown[index - 1] ?? pageNumber - 1);
		if (1 === gap) {
			return [pageNumber];
		}
		return 2 === gap ? [pageNumber - 1, pageNumber] : [null, pageNumber];
	});
}
