import { expect, test } from 'vitest';
import { handoverWarning } from './handover-warning';

test('an amount above what the giver has warns, and lets them continue', () => {
	expect(handoverWarning('$1.200.000', 1_000_000)).toBe(
		'Es más de lo que tiene. Puedes continuar igual'
	);
});

test('an amount equal to or below what the giver has, or nothing typed, does not warn', () => {
	expect(handoverWarning('1.000.000', 1_000_000)).toBeNull();
	expect(handoverWarning('500.000', 1_000_000)).toBeNull();
	expect(handoverWarning('', 1_000_000)).toBeNull();
});

test('a giver with a negative Tiene is over with any amount', () => {
	expect(handoverWarning('1', -5000)).not.toBeNull();
});
