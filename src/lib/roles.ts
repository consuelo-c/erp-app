export const ROLES = ['ADMIN', 'MANAGER', 'SALES', 'WAREHOUSE', 'DRIVER'] as const;

export type Role = (typeof ROLES)[number];

export const POLICIES = {
	anyLogin: ROLES,
	orders: ['ADMIN', 'MANAGER', 'SALES'],
	lateOrderEdits: ['ADMIN', 'MANAGER'],
	correctsOrderStatus: ['ADMIN', 'MANAGER'],
	tripLockExempt: ['ADMIN', 'MANAGER'],
	bookVacationSeason: ['ADMIN', 'MANAGER'],
	reschedulesTrips: ['ADMIN', 'MANAGER', 'DRIVER'],
	quotes: ['ADMIN', 'MANAGER', 'SALES'],
	receivables: ['ADMIN', 'MANAGER', 'SALES'],
	fullTimeline: ['ADMIN', 'MANAGER', 'SALES'],
	recordsPayments: ['ADMIN', 'MANAGER', 'SALES', 'DRIVER'],
	paysOut: ['ADMIN', 'MANAGER'],
	refundsDeposits: ['ADMIN', 'MANAGER', 'SALES'],
	driverPayments: ['DRIVER'],
	paymentReceipts: ['ADMIN', 'MANAGER', 'SALES'],
	managesCash: ['ADMIN', 'MANAGER'],
	readsCashBook: ['ADMIN', 'MANAGER', 'SALES'],
	cashBookTotals: ['ADMIN', 'MANAGER'],
	editsMovements: ['ADMIN', 'MANAGER'],
	takesCash: ['SALES', 'DRIVER'],
	readsCashTab: ['ADMIN', 'MANAGER', 'SALES', 'DRIVER'],
	receivesHandovers: ['ADMIN', 'MANAGER', 'SALES'],
	countsCash: ['ADMIN', 'MANAGER'],
	contacts: ['ADMIN', 'MANAGER', 'SALES'],
	lockedContactFields: ['ADMIN', 'MANAGER'],
	contactLabels: ['ADMIN', 'MANAGER'],
	products: ['ADMIN', 'MANAGER', 'SALES'],
	manageProducts: ['ADMIN', 'MANAGER'],
	inventoryCount: ['ADMIN', 'MANAGER', 'SALES', 'WAREHOUSE', 'DRIVER'],
	inventoryReview: ['ADMIN', 'MANAGER'],
	incidents: ['ADMIN', 'MANAGER', 'SALES'],
	employees: ['ADMIN', 'MANAGER'],
	payroll: ['ADMIN', 'MANAGER'],
	everyonesHours: ['ADMIN', 'MANAGER'],
	logins: ['ADMIN'],
	settings: ['ADMIN', 'MANAGER'],
	numbering: ['ADMIN'],
	overrideClosedDate: ['ADMIN'],
	reports: ['ADMIN', 'MANAGER'],
	subrental: ['ADMIN', 'MANAGER', 'SALES'],
	productsToReady: ['ADMIN', 'MANAGER', 'SALES', 'WAREHOUSE', 'DRIVER'],
	cashBookLink: ['ADMIN', 'MANAGER'],
	postsFutureCash: ['ADMIN', 'MANAGER']
} as const satisfies Record<string, readonly Role[]>;

export type Policy = keyof typeof POLICIES;

export function holdsAnyRole(roles: readonly Role[], allowed: readonly Role[]): boolean {
	return allowed.some((role) => roles.includes(role));
}

export function hasCashTab(roles: readonly Role[]): boolean {
	return holdsAnyRole(roles, POLICIES.takesCash) && !holdsAnyRole(roles, POLICIES.managesCash);
}
