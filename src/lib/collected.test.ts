import { expect, test } from 'vitest';
import { collectedHint, splitCollected } from './collected';

const owed = { installment: 850_000, deposit: 200_000 };

test('the amount fills the Saldo first, then the deposit', () => {
	expect(splitCollected(1_050_000, owed)).toEqual({ installment: 850_000, deposit: 200_000 });
	expect(splitCollected(500_000, owed)).toEqual({ installment: 500_000, deposit: 0 });
	expect(splitCollected(900_000, owed)).toEqual({ installment: 850_000, deposit: 50_000 });
});

test('an order with no Saldo left puts everything on the deposit', () => {
	expect(splitCollected(120_000, { installment: 0, deposit: 200_000 })).toEqual({
		installment: 0,
		deposit: 120_000
	});
});

test('the hint names each part that is written, or nothing for no amount', () => {
	expect(collectedHint({ installment: 850_000, deposit: 200_000 })).toBe(
		'Se registra: Abono $850.000 + Depósito $200.000'
	);
	expect(collectedHint({ installment: 500_000, deposit: 0 })).toBe('Se registra: Abono $500.000');
	expect(collectedHint({ installment: 0, deposit: 50_000 })).toBe('Se registra: Depósito $50.000');
	expect(collectedHint({ installment: 0, deposit: 0 })).toBeNull();
});
