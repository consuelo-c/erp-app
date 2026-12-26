import { formatPesos } from './format';
import { parsePesos } from './payroll';

export type CuadreDifference = {
	state: 'none' | 'exact' | 'short' | 'over';
	amount: number;
	sentence: string;
};

export function hasDifference({ state }: CuadreDifference): boolean {
	return 'short' === state || 'over' === state;
}

export function cuadreDifference(counted: string, balance: number, name: string): CuadreDifference {
	if (!/\d/.test(counted)) {
		return { state: 'none', amount: 0, sentence: '' };
	}
	const amount = parsePesos(counted) - balance;
	if (0 === amount) {
		return { state: 'exact', amount, sentence: '' };
	}
	const kind = 0 < amount ? 'un ingreso' : 'un egreso';
	return {
		state: 0 < amount ? 'over' : 'short',
		amount,
		sentence: `Se registrará ${kind} de ${formatPesos(Math.abs(amount))} en la cuenta de ${name}.`
	};
}
