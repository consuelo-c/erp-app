// PROTOTYPE (#886), throwaway: never merged.
import { CASH_CONCEPT_LABELS } from '$lib/labels';
import type { CashConcept } from '$lib/server/services/cash';

export const ALL = Object.keys(CASH_CONCEPT_LABELS) as CashConcept[];

// The P&L's lines, as reports.ts' PROFIT_AND_LOSS_CONCEPTS, with the page's labels.
export const PNL_LINES: { label: string; concepts: CashConcept[] }[] = [
	{ label: 'Recaudado', concepts: ['INSTALLMENT', 'INSTALLMENT_REFUND', 'CANCELLATION_FEE'] },
	{ label: 'Otros ingresos', concepts: ['OTHER_INCOME'] },
	{ label: 'Cobrado por novedades', concepts: ['DAMAGE_CHARGE'] },
	{ label: 'Transporte', concepts: ['TRANSPORT_EXPENSE', 'CARRIER_PAYMENT'] },
	{ label: 'Insumos', concepts: ['SUPPLIES_EXPENSE'] },
	{ label: 'Salarios', concepts: ['PAYROLL'] },
	{ label: 'Arriendo', concepts: ['RENT'] },
	{ label: 'Otros egresos', concepts: ['OTHER_EXPENSE'] }
];

export function options(seesPayroll: boolean): CashConcept[] {
	return ALL.filter((concept) => seesPayroll || 'PAYROLL' !== concept);
}
