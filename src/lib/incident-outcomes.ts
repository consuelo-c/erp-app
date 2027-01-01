export const INCIDENT_OUTCOMES = ['LOST', 'UNRECOVERABLE', 'RECOVERABLE', 'DIRTY'] as const;
export const RESPONSIBLE_PARTIES = ['UNDETERMINED', 'CLIENT', 'CARRIER', 'COMPANY'] as const;
export const SUBTRACTING_OUTCOMES: readonly IncidentOutcome[] = ['LOST', 'UNRECOVERABLE'];

export type IncidentOutcome = (typeof INCIDENT_OUTCOMES)[number];
export type ResponsibleParty = (typeof RESPONSIBLE_PARTIES)[number];

export function isSubtracting(outcome: IncidentOutcome | null): boolean {
	return null !== outcome && SUBTRACTING_OUTCOMES.includes(outcome);
}

export function isLockedResponsible(item: { responsible: ResponsibleParty }): boolean {
	return 'UNDETERMINED' !== item.responsible;
}

export function subtractedByProduct(
	items: { product_id: number; qty: number; outcome: IncidentOutcome | null }[]
): Map<number, number> {
	const totals = new Map<number, number>();
	for (const item of items.filter((each) => isSubtracting(each.outcome))) {
		totals.set(item.product_id, (totals.get(item.product_id) ?? 0) + item.qty);
	}
	return totals;
}
