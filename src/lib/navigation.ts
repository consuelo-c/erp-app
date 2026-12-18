import type { ComponentProps } from 'svelte';
import { resolve } from '$app/paths';
import type Icon from '#lib/components/Icon.svelte';
import { holdsAnyRole, POLICIES, type Policy, type Role } from '#lib/roles.ts';

type IconName = ComponentProps<typeof Icon>['name'];

type MenuPage = {
	label: string;
	href: string;
	policy?: Policy;
};

type MenuParent = {
	label: string;
	icon: IconName;
	children: MenuPage[];
};

type MenuPageLink = { label: string; href: string };

export type MenuEntry = {
	label: string;
	icon: IconName;
	children: MenuPageLink[];
};

const MENU: MenuParent[] = [
	{
		label: 'Operación',
		icon: 'truck',
		children: [
			{ label: 'Despachos', href: resolve('/despachos') },
			{ label: 'Pedidos', href: resolve('/pedidos'), policy: 'orders' },
			{ label: 'Cotizaciones', href: resolve('/cotizaciones'), policy: 'quotes' },
			{
				label: 'Alistar (Prod por fecha)',
				href: resolve('/reportes/alistar'),
				policy: 'productsToReady'
			}
		]
	},
	{
		label: 'Productos/Inventario',
		icon: 'package',
		children: [
			{ label: 'Productos', href: resolve('/productos'), policy: 'products' },
			{ label: 'Conteos', href: resolve('/inventario'), policy: 'inventoryCount' }
		]
	},
	{
		label: 'Pagos/Efectivo',
		icon: 'wallet',
		children: [
			{ label: 'Cuentas de cobro', href: resolve('/cuentas-de-cobro'), policy: 'receivables' },
			{ label: 'Caja', href: resolve('/caja'), policy: 'readsCashBook' },
			{ label: 'Efectivo por entregar', href: resolve('/efectivo'), policy: 'readsCashTab' }
		]
	},
	{
		label: 'Nómina y Contactos',
		icon: 'users',
		children: [
			{ label: 'Personal', href: resolve('/personal'), policy: 'employees' },
			{ label: 'Nómina', href: resolve('/nomina'), policy: 'payroll' },
			{ label: 'Horas', href: resolve('/horas') },
			{ label: 'Contactos', href: resolve('/contactos'), policy: 'contacts' }
		]
	},
	{
		label: 'Reportes',
		icon: 'chart',
		children: [
			{ label: 'Planilla horas', href: resolve('/horas/equipo'), policy: 'everyonesHours' },
			{
				label: 'Entregas de efectivo',
				href: resolve('/reportes/efectivo'),
				policy: 'managesCash'
			},
			{
				label: 'Pérdidas y ganancias',
				href: resolve('/reportes/perdidas-y-ganancias'),
				policy: 'reports'
			},
			{
				label: 'Subalquiler',
				href: resolve('/reportes/subalquiler'),
				policy: 'subrental'
			},
			{ label: 'Auditoría', href: resolve('/reportes/auditoria'), policy: 'reports' }
		]
	},
	{
		label: 'Admin',
		icon: 'settings',
		children: [
			{ label: 'Configuración', href: resolve('/configuracion'), policy: 'settings' },
			{ label: 'Nómina', href: resolve('/configuracion/nomina'), policy: 'settings' },
			{ label: 'Festivos', href: resolve('/configuracion/festivos'), policy: 'settings' },
			{
				label: 'Temporada de vacaciones',
				href: resolve('/configuracion/temporada'),
				policy: 'settings'
			},
			{ label: 'Editar ayuda', href: resolve('/configuracion/ayuda'), policy: 'settings' },
			{ label: 'Términos', href: resolve('/configuracion/terminos'), policy: 'settings' },
			{ label: 'Pagos Bre-B', href: resolve('/configuracion/bre-b'), policy: 'settings' },
			{ label: 'Etiquetas', href: resolve('/configuracion/etiquetas'), policy: 'contactLabels' },
			{ label: 'Numeración', href: resolve('/configuracion/numeracion'), policy: 'numbering' },
			{ label: 'Logins', href: resolve('/logins'), policy: 'logins' }
		]
	},
	{ label: 'Ayuda', icon: 'help', children: [{ label: 'Ayuda', href: resolve('/ayuda') }] }
];

function canOpen(page: MenuPage, roles: readonly Role[]): boolean {
	return undefined === page.policy || holdsAnyRole(roles, POLICIES[page.policy]);
}

export function getMenu(roles: readonly Role[]): MenuEntry[] {
	return MENU.flatMap(({ label, icon, children }) => {
		const openChildren = children
			.filter((child) => canOpen(child, roles))
			.map((child) => ({ label: child.label, href: child.href }));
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

export type BarSlot = { label: string; icon: IconName; href: string };

const BAR: BarSlot[][] = [
	[{ label: 'Despachos', icon: 'truck', href: resolve('/despachos') }],
	[{ label: 'Horas', icon: 'clock', href: resolve('/horas') }],
	[{ label: 'Alistar', icon: 'clipboard-list', href: resolve('/reportes/alistar') }],
	[{ label: 'Efectivo', icon: 'wallet', href: resolve('/efectivo') }]
];

export function getBarSlots(menu: MenuEntry[]): BarSlot[] {
	const hrefs = new Set(getPages(menu).map(({ href }) => href));
	return BAR.flatMap((choices) => choices.filter(({ href }) => hrefs.has(href)).slice(0, 1));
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
