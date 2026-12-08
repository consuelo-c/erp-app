import type { ComponentProps } from 'svelte';
import { resolve } from '$app/paths';
import type Icon from '$lib/components/Icon.svelte';
import { holdsAnyRole, POLICIES, type Policy, type Role } from '$lib/roles';

type IconName = ComponentProps<typeof Icon>['name'];

type MenuPage = {
	label: string;
	href: string;
	policy?: Policy;
};

type MenuParent = {
	label: string;
	icon: IconName;
	page?: Omit<MenuPage, 'label'> & { label?: string };
	children: MenuPage[];
};

export type MenuEntry = {
	label: string;
	icon: IconName;
	href: string;
	ownHref?: string;
	ownLabel?: string;
	children: MenuPageLink[];
};

type MenuPageLink = { label: string; href: string };

const MENU: MenuParent[] = [
	{ label: 'Despachos', icon: 'truck', page: { href: resolve('/despachos') }, children: [] },
	{
		label: 'Pedidos',
		icon: 'file',
		page: { href: resolve('/pedidos'), policy: 'orders' },
		children: [{ label: 'Cotizaciones', href: resolve('/cotizaciones'), policy: 'quotes' }]
	},
	{
		label: 'Productos/Inventario',
		icon: 'package',
		page: { label: 'Productos', href: resolve('/productos'), policy: 'products' },
		children: [
			{ label: 'Nuevo conteo', href: resolve('/inventario'), policy: 'inventoryCount' },
			{ label: 'Confirmar conteo', href: resolve('/inventario/revisar'), policy: 'inventoryReview' }
		]
	},
	{
		label: 'Contactos',
		icon: 'contact',
		page: { href: resolve('/contactos'), policy: 'contacts' },
		children: []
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
		label: 'Nómina',
		icon: 'users',
		page: { label: 'Personal', href: resolve('/personal'), policy: 'employees' },
		children: [
			{ label: 'Nómina', href: resolve('/nomina'), policy: 'payroll' },
			{ label: 'Horas', href: resolve('/horas') },
			{ label: 'Logins', href: resolve('/logins'), policy: 'logins' }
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
			{
				label: 'Alistar (Prod por fecha)',
				href: resolve('/reportes/alistar'),
				policy: 'productsToReady'
			},
			{ label: 'Auditoría', href: resolve('/reportes/auditoria'), policy: 'reports' }
		]
	},
	{
		label: 'Configuración',
		icon: 'settings',
		page: { href: resolve('/configuracion'), policy: 'settings' },
		children: [
			{ label: 'Nómina', href: resolve('/configuracion/nomina'), policy: 'settings' },
			{ label: 'Festivos', href: resolve('/configuracion/festivos'), policy: 'settings' },
			{ label: 'Ayuda', href: resolve('/configuracion/ayuda'), policy: 'settings' },
			{ label: 'Términos', href: resolve('/configuracion/terminos'), policy: 'settings' },
			{ label: 'Etiquetas', href: resolve('/configuracion/etiquetas'), policy: 'contactLabels' }
		]
	},
	{ label: 'Ayuda', icon: 'help', page: { href: resolve('/ayuda') }, children: [] }
];

function canOpen(page: Pick<MenuPage, 'policy'>, roles: readonly Role[]): boolean {
	return undefined === page.policy || holdsAnyRole(roles, POLICIES[page.policy]);
}

function getOwnPage(page: MenuParent['page'], roles: readonly Role[]) {
	const isOpen = undefined !== page && canOpen(page, roles);
	return { ownHref: isOpen ? page.href : undefined, ownLabel: isOpen ? page.label : undefined };
}

export function getMenu(roles: readonly Role[]): MenuEntry[] {
	return MENU.flatMap(({ label, icon, page, children }) => {
		const own = getOwnPage(page, roles);
		const openChildren = children
			.filter((child) => canOpen(child, roles))
			.map((child) => ({ label: child.label, href: child.href }));
		const href = own.ownHref ?? openChildren[0]?.href;
		if (undefined === href) {
			return [];
		}
		return [{ label, icon, href, ...own, children: openChildren }];
	});
}

export function getParentPages({ label, ownHref, ownLabel, children }: MenuEntry): MenuPageLink[] {
	return undefined === ownHref
		? children
		: [{ label: ownLabel ?? label, href: ownHref }, ...children];
}

function findPageOf<Page extends { href: string }>(pages: Page[], pathname: string) {
	return pages
		.filter(({ href }) => pathname === href || pathname.startsWith(`${href}/`))
		.sort((first, second) => second.href.length - first.href.length)[0];
}

export function findCurrentHref(menu: MenuEntry[], pathname: string): string | undefined {
	return findPageOf(menu.flatMap(getParentPages), pathname)?.href;
}

export function findPageLabel(pathname: string): string | undefined {
	const pages = MENU.flatMap(({ label, page, children }) =>
		page ? [{ label: page.label ?? label, href: page.href }, ...children] : children
	);
	return findPageOf(pages, pathname)?.label;
}

export function isAccordionParent(parent: MenuEntry): boolean {
	return 1 < getParentPages(parent).length;
}

export function findCurrentParent(menu: MenuEntry[], currentHref: string | undefined) {
	return undefined === currentHref
		? undefined
		: menu.find((parent) => getParentPages(parent).some(({ href }) => href === currentHref));
}

export type BarSlot = { label: string; icon: IconName; href: string };

const BAR: BarSlot[][] = [
	[{ label: 'Despachos', icon: 'truck', href: resolve('/despachos') }],
	[{ label: 'Horas', icon: 'clock', href: resolve('/horas') }],
	[{ label: 'Alistar', icon: 'clipboard-list', href: resolve('/reportes/alistar') }],
	[{ label: 'Efectivo', icon: 'wallet', href: resolve('/efectivo') }]
];

export function getBarSlots(menu: MenuEntry[]): BarSlot[] {
	const hrefs = new Set(menu.flatMap(getParentPages).map(({ href }) => href));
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
