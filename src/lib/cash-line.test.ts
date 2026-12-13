import { expect, test } from 'vitest';
import { countLineWarning, type CountLine } from './cash-line';

const juan: CountLine = { name: 'Juan', date: '2026-12-01', sequence: 40 };

test('a date before the latest cuadre warns, naming the person and the cuadre date', () => {
	expect(countLineWarning(juan, '2026-11-30')).toBe(
		'Es anterior al último cuadre de Juan (1 dic): no entra en su efectivo por entregar.'
	);
});

test('a date after the cuadre, or a new save on its own date, does not warn', () => {
	expect(countLineWarning(juan, '2026-12-02')).toBeNull();
	expect(countLineWarning(juan, '2026-12-01')).toBeNull();
});

test('an edit on the cuadre date warns only for a movement recorded before the cuadre', () => {
	expect(countLineWarning(juan, '2026-12-01', 39)).toContain('Juan (1 dic)');
	expect(countLineWarning(juan, '2026-12-01', 41)).toBeNull();
});

test('a person with no cuadre never warns', () => {
	expect(countLineWarning(null, '2020-01-01')).toBeNull();
});

test('a half-typed date never warns', () => {
	expect(countLineWarning(juan, '')).toBeNull();
});
