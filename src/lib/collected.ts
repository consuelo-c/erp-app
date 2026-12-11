import { formatPesos } from './format';

export type Collected = { installment: number; deposit: number };

/** What «Registrar lo cobrado» writes for an amount: the Saldo first, the rest as deposit. */
export function splitCollected(amount: number, owed: Collected): Collected {
	const installment = Math.min(amount, owed.installment);
	return { installment, deposit: amount - installment };
}

export function collectedHint({ installment, deposit }: Collected): string | null {
	const parts = [
		0 < installment ? `Abono ${formatPesos(installment)}` : null,
		0 < deposit ? `Depósito ${formatPesos(deposit)}` : null
	].filter((part) => null !== part);
	return 0 === parts.length ? null : `Se registra: ${parts.join(' + ')}`;
}
