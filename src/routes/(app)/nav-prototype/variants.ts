// PROTOTYPE for #864, throwaway: never merge. Four variants of the accordion menu and the
// four-icon bar, switched with ?nav=A|B|C|D on any page of the shell.
import { resolve } from '$app/paths';
import type { BarSlot, MenuEntry } from '$lib/navigation';

export type NavVariant = {
	key: 'A' | 'B' | 'C' | 'D';
	name: string;
	/** Several sections open at once, or one at a time. */
	isMulti: boolean;
	/** The open sections survive a reload (localStorage). */
	isRemembered: boolean;
	/** How a parent's own page lists among its children. */
	ownLabel: (parent: MenuEntry) => string;
	/** The phone menu. */
	drawerSide: 'left' | 'right';
	drawerTheme: 'dark' | 'light';
	/** The phone menu covers the whole screen, bar included. */
	isFullScreen: boolean;
	/** On the phone, the session row goes above Despachos, away from the thumb. */
	isSessionFirst: boolean;
	/** The drawer stops above the bar, and «Más» turns into its ×: a second tap closes it. */
	isClosedFromBar: boolean;
	/** On the phone, the menu sits at the bottom, by the thumb; the empty space is above it. */
	isBottomAligned: boolean;
	/** A section's pages slide open and closed instead of appearing. */
	isAnimated: boolean;
	bar: BarSlot[];
};

const despachos = { icon: 'truck', href: resolve('/despachos') } as const;
const horas = { icon: 'clock', href: resolve('/horas') } as const;
const alistar = { icon: 'clipboard-list', href: resolve('/reportes/alistar') } as const;
const efectivo = { icon: 'wallet', href: resolve('/efectivo') } as const;

export const VARIANTS: NavVariant[] = [
	{
		key: 'A',
		name: 'Uno a la vez, cajón oscuro desde la izquierda',
		isMulti: false,
		isRemembered: false,
		ownLabel: (parent) => parent.ownLabel ?? parent.label,
		drawerSide: 'left',
		drawerTheme: 'dark',
		isFullScreen: false,
		isSessionFirst: false,
		isClosedFromBar: false,
		isBottomAligned: false,
		isAnimated: false,
		bar: [
			{ label: 'Despachos', ...despachos },
			{ label: 'Horas', ...horas },
			{ label: 'Alistar', ...alistar },
			{ label: 'Efectivo', ...efectivo }
		]
	},
	{
		key: 'B',
		name: 'Varios abiertos y recordados, cajón claro desde la derecha',
		isMulti: true,
		isRemembered: true,
		ownLabel: (parent) => parent.ownLabel ?? parent.label,
		drawerSide: 'right',
		drawerTheme: 'light',
		isFullScreen: false,
		isSessionFirst: false,
		isClosedFromBar: false,
		isBottomAligned: false,
		isAnimated: false,
		bar: [
			{ label: 'Despachos', ...despachos },
			{ label: 'Alistar', ...alistar },
			{ label: 'Entregar', ...efectivo },
			{ label: 'Horas', ...horas }
		]
	},
	{
		key: 'C',
		name: 'Uno a la vez recordado, «Ver todo», pantalla completa',
		isMulti: false,
		isRemembered: true,
		ownLabel: () => 'Ver todo',
		drawerSide: 'left',
		drawerTheme: 'light',
		isFullScreen: true,
		isSessionFirst: false,
		isClosedFromBar: false,
		isBottomAligned: false,
		isAnimated: false,
		bar: [
			{ label: 'Despacho', ...despachos },
			{ label: 'Horas', ...horas },
			{ label: 'Alistar', ...alistar },
			{ label: 'Efectivo', ...efectivo }
		]
	},
	{
		key: 'D',
		name: 'A, desde la derecha, sesión arriba, menú abajo, «Más» cierra',
		isMulti: false,
		isRemembered: false,
		ownLabel: (parent) => parent.ownLabel ?? parent.label,
		drawerSide: 'right',
		drawerTheme: 'dark',
		isFullScreen: false,
		isSessionFirst: true,
		isClosedFromBar: true,
		isBottomAligned: true,
		isAnimated: true,
		bar: [
			{ label: 'Despachos', ...despachos },
			{ label: 'Horas', ...horas },
			{ label: 'Alistar', ...alistar },
			{ label: 'Efectivo', ...efectivo }
		]
	}
];

export function findVariant(key: string | null): NavVariant {
	return VARIANTS.find((variant) => variant.key === key) ?? VARIANTS[0];
}
