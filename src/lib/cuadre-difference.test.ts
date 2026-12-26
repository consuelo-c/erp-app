import { expect, test } from 'vitest';
import { cuadreDifference, hasDifference } from './cuadre-difference';

test('text with no digits is no count, so no difference', () => {
	expect(cuadreDifference('abc', 100_000, 'Carlos').state).toBe('none');
	expect(cuadreDifference('$', 100_000, 'Carlos').state).toBe('none');
});

test('only a short or an over count has a difference to book', () => {
	expect(hasDifference(cuadreDifference('95.000', 100_000, 'Carlos'))).toBe(true);
	expect(hasDifference(cuadreDifference('120.000', 100_000, 'Carlos'))).toBe(true);
	expect(hasDifference(cuadreDifference('100.000', 100_000, 'Carlos'))).toBe(false);
	expect(hasDifference(cuadreDifference('', 100_000, 'Carlos'))).toBe(false);
});

test('an empty count has no difference to show', () => {
	expect(cuadreDifference('', 100_000, 'Carlos')).toEqual({
		state: 'none',
		amount: 0,
		sentence: ''
	});
	expect(cuadreDifference('  ', 100_000, 'Carlos').state).toBe('none');
});

test('an exact count has no difference and needs no question', () => {
	expect(cuadreDifference('100.000', 100_000, 'Carlos')).toEqual({
		state: 'exact',
		amount: 0,
		sentence: ''
	});
});

test('a short count books an egreso on the person', () => {
	expect(cuadreDifference('95.000', 100_000, 'Carlos')).toEqual({
		state: 'short',
		amount: -5000,
		sentence: 'Se registrará un egreso de $5.000 en la cuenta de Carlos.'
	});
});

test('an over count books an ingreso on the person', () => {
	expect(cuadreDifference('$120.500', 100_000, 'Carlos')).toEqual({
		state: 'over',
		amount: 20_500,
		sentence: 'Se registrará un ingreso de $20.500 en la cuenta de Carlos.'
	});
});
