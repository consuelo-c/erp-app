// PROTOTYPE, throwaway (#1230). Never merge to main.
/* eslint-disable -- throwaway prototype (#1230) */
import type { ComponentProps } from 'svelte';
import { resolve } from '$app/paths';
import type Icon from '#lib/components/Icon.svelte';
import { holdsAnyRole, POLICIES, ROLES, type Policy, type Role } from '#lib/roles.ts';

type IconName = ComponentProps<typeof Icon>['name'];

type ProtoPage = { label: string; href: string; policy?: Policy; heading?: string };
export type ProtoGroup = { label: string; icon: IconName; children: ProtoPage[] };

export const PROTO_VARIANTS = [
	{ key: '0', name: 'Actual' },
	{ key: 'A', name: 'Acordeón con iconos' },
	{ key: 'B', name: 'Encabezados de sección' },
	{ key: 'C', name: 'Riel con línea' }
];

const TREE: ProtoGroup[] = [
	{
		label: 'Operación',
		icon: 'truck',
		children: [
			{ label: 'Despachos', href: resolve('/(app)/despachos') },
			{ label: 'Pedidos', href: resolve('/(app)/pedidos'), policy: 'orders' },
			{ label: 'Cotizaciones', href: resolve('/(app)/cotizaciones'), policy: 'quotes' },
			{ label: 'Alistar', href: resolve('/(app)/reportes/alistar'), policy: 'productsToReady' }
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
				href: resolve('/(app)/reportes/efectivo'),
				policy: 'managesCash'
			}
		]
	},
	{
		label: 'Horas',
		icon: 'clock',
		children: [
			{ label: 'Mi semana', href: resolve('/(app)/horas') },
			{ label: 'Por empleado', href: resolve('/(app)/horas/empleado'), policy: 'everyonesHours' },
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
			{ label: 'Subalquiler', href: resolve('/(app)/reportes/subalquiler'), policy: 'subrental' },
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
				heading: 'Nómina'
			},
			{ label: 'Festivos', href: resolve('/(app)/configuracion/festivos'), policy: 'settings' },
			{
				label: 'Temporada de vacaciones',
				href: resolve('/(app)/configuracion/temporada'),
				policy: 'settings'
			}
		]
	}
];

export const AYUDA_HREF = resolve('/(app)/ayuda');

function canOpen(page: ProtoPage, roles: readonly Role[]) {
	return undefined === page.policy || holdsAnyRole(roles, POLICIES[page.policy]);
}

export function getProtoTree(roles: readonly Role[]): ProtoGroup[] {
	return TREE.flatMap((group) => {
		const children = group.children.filter((page) => canOpen(page, roles));
		return 0 === children.length ? [] : [{ ...group, children }];
	});
}

export function findProtoCurrent(tree: ProtoGroup[], pathname: string): string | undefined {
	return tree
		.flatMap(({ children }) => children)
		.filter(({ href }) => pathname === href || pathname.startsWith(`${href}/`))
		.sort((first, second) => second.href.length - first.href.length)[0]?.href;
}

export type ProtoSlot = { label: string; icon: IconName; href: string };

const SLOT = {
	despachos: { label: 'Despachos', icon: 'truck', href: resolve('/(app)/despachos') },
	pedidos: { label: 'Pedidos', icon: 'clipboard', href: resolve('/(app)/pedidos') },
	cotizaciones: { label: 'Cotizaciones', icon: 'file', href: resolve('/(app)/cotizaciones') },
	caja: { label: 'Caja', icon: 'receipt', href: resolve('/(app)/caja') },
	contactos: { label: 'Contactos', icon: 'contact', href: resolve('/(app)/contactos') },
	alistar: { label: 'Alistar', icon: 'clipboard-list', href: resolve('/(app)/reportes/alistar') },
	conteos: { label: 'Conteos', icon: 'package', href: resolve('/(app)/inventario') },
	horas: { label: 'Horas', icon: 'clock', href: resolve('/(app)/horas') },
	efectivo: { label: 'Efectivo', icon: 'wallet', href: resolve('/(app)/efectivo') }
} satisfies Record<string, ProtoSlot>;

const BARS: Record<Role, ProtoSlot[]> = {
	ADMIN: [SLOT.despachos, SLOT.pedidos, SLOT.cotizaciones, SLOT.caja],
	MANAGER: [SLOT.despachos, SLOT.pedidos, SLOT.cotizaciones, SLOT.caja],
	SALES: [SLOT.pedidos, SLOT.cotizaciones, SLOT.contactos, SLOT.despachos],
	WAREHOUSE: [SLOT.despachos, SLOT.alistar, SLOT.conteos, SLOT.horas],
	DRIVER: [SLOT.despachos, SLOT.horas, SLOT.alistar, SLOT.efectivo]
};

export function getProtoBar(roles: readonly Role[], tree: ProtoGroup[]): ProtoSlot[] {
	const hrefs = new Set(tree.flatMap(({ children }) => children.map(({ href }) => href)));
	const held = ROLES.filter((role) => roles.includes(role));
	const leading = held.find((role) => 'ADMIN' === role || 'MANAGER' === role);
	const bars = (leading ? [leading] : held).map((role) => BARS[role]);
	const slots: ProtoSlot[] = [];
	for (let index = 0; index < 4; index++) {
		for (const bar of bars) {
			const slot = bar[index];
			if (slot && hrefs.has(slot.href) && !slots.includes(slot) && slots.length < 4) {
				slots.push(slot);
			}
		}
	}
	return slots;
}

export const PROTO_ROLE_SETS = [
	{ key: '', name: 'Sesión real' },
	{ key: 'ADMIN', name: 'ADMIN' },
	{ key: 'SALES', name: 'SALES' },
	{ key: 'WAREHOUSE', name: 'WAREHOUSE' },
	{ key: 'DRIVER', name: 'DRIVER' },
	{ key: 'SALES,WAREHOUSE', name: 'SALES + WAREHOUSE' }
];
