export const ROLES = ['ADMIN', 'MANAGER', 'SALES', 'WAREHOUSE', 'DRIVER'] as const;

export type Role = (typeof ROLES)[number];

/**
 * Who may do each thing, keyed by capability rather than by the roles it holds today: two keys
 * with the same roles stay two, so either can change alone. Every guard and menu page names one.
 */
export const POLICIES = {
	anyLogin: ROLES,
	orders: ['ADMIN', 'MANAGER', 'SALES'],
	quotes: ['ADMIN', 'MANAGER', 'SALES'],
	receivables: ['ADMIN', 'MANAGER', 'SALES'],
	fullTimeline: ['ADMIN', 'MANAGER', 'SALES'],
	recordsPayments: ['ADMIN', 'MANAGER', 'SALES', 'DRIVER'],
	paysOut: ['ADMIN', 'MANAGER'],
	// Giving the client's deposit back, in any amount up to what's held: the office's, not only the drawer's.
	refundsDeposits: ['ADMIN', 'MANAGER', 'SALES'],
	driverPayments: ['DRIVER'],
	paymentReceipts: ['ADMIN', 'MANAGER', 'SALES'],
	// The drawer: their cash is already the company's, so they have no tab.
	managesCash: ['ADMIN', 'MANAGER'],
	// Caja's book and a movement's detail and notas; recording, editing and offsetting stay the drawer's.
	readsCashBook: ['ADMIN', 'MANAGER', 'SALES'],
	// The book's Entradas, Salidas and Neto: what the company made.
	cashBookTotals: ['ADMIN', 'MANAGER'],
	// Fixing a typo on a recorded movement in place, instead of offsetting and re-recording it.
	editsMovements: ['ADMIN', 'MANAGER'],
	// The roles that take cash for the company: the warehouse never does.
	takesCash: ['SALES', 'DRIVER'],
	readsCashTab: ['ADMIN', 'MANAGER', 'SALES', 'DRIVER'],
	// Who receives an entrega de efectivo: a Sales rep into their tab, the drawer into the drawer.
	receivesHandovers: ['ADMIN', 'MANAGER', 'SALES'],
	// A cuadre: the drawer counts a person's cash and resets their envelope to it.
	countsCash: ['ADMIN', 'MANAGER'],
	contacts: ['ADMIN', 'MANAGER', 'SALES'],
	lockedContactFields: ['ADMIN', 'MANAGER'],
	contactLabels: ['ADMIN', 'MANAGER'],
	products: ['ADMIN', 'MANAGER', 'SALES'],
	manageProducts: ['ADMIN', 'MANAGER'],
	inventoryCount: ['ADMIN', 'MANAGER', 'WAREHOUSE', 'DRIVER'],
	inventoryReview: ['ADMIN', 'MANAGER'],
	incidents: ['ADMIN', 'MANAGER'],
	employees: ['ADMIN', 'MANAGER'],
	payroll: ['ADMIN', 'MANAGER'],
	everyonesHours: ['ADMIN', 'MANAGER'],
	logins: ['ADMIN'],
	settings: ['ADMIN', 'MANAGER'],
	overrideClosedDate: ['ADMIN'],
	reports: ['ADMIN', 'MANAGER'],
	subrental: ['ADMIN', 'MANAGER', 'SALES'],
	productsToReady: ['ADMIN', 'MANAGER', 'SALES', 'WAREHOUSE', 'DRIVER'],
	cashBookLink: ['ADMIN', 'MANAGER']
} as const satisfies Record<string, readonly Role[]>;

export type Policy = keyof typeof POLICIES;

/** Whether a login holding `roles` holds at least one of `allowed`, a policy's roles. */
export function holdsAnyRole(roles: readonly Role[], allowed: readonly Role[]): boolean {
	return allowed.some((role) => roles.includes(role));
}

/** Whether a login has an Efectivo por entregar: it takes cash and isn't the drawer. */
export function hasCashTab(roles: readonly Role[]): boolean {
	return holdsAnyRole(roles, POLICIES.takesCash) && !holdsAnyRole(roles, POLICIES.managesCash);
}
