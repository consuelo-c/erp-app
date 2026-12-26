import { parsePesos } from './payroll';

export function handoverWarning(typedAmount: string, balance: number): string | null {
	return parsePesos(typedAmount) > balance
		? 'Es más de lo que tiene. Puedes continuar igual'
		: null;
}
