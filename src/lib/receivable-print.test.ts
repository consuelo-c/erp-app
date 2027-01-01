import { expect, test } from 'vitest';
import { isPartlyPaid } from './receivable-print.ts';

test.each([
	['paid in full', { paid: 1000, balance: 0, isVoid: false }, false],
	['unpaid', { paid: 0, balance: 1000, isVoid: false }, false],
	['partly paid', { paid: 400, balance: 600, isVoid: false }, true],
	['partly paid but Anulada', { paid: 400, balance: 600, isVoid: true }, false]
])('a cuenta %s needs the confirmation: %s', (_name, cuenta, expected) => {
	expect(isPartlyPaid(cuenta)).toBe(expected);
});
