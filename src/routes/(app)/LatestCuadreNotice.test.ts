import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import { withoutComments } from '#lib/test-html.ts';
import LatestCuadreNotice from './LatestCuadreNotice.svelte';

const line = { name: 'Juan', date: '2026-12-01', sequence: 40 };

function bodyOf(date: string, recordedSequence: number | null = null): string {
	return withoutComments(
		render(LatestCuadreNotice, { props: { line, date, recordedSequence } }).body
	);
}

test('a date before the cuadre shows the warning as a notice', () => {
	expect(bodyOf('2026-11-30')).toContain(
		'Es anterior al último cuadre de Juan (1 dic): no entra en su efectivo por entregar.'
	);
});

test('a date after the cuadre shows nothing', () => {
	expect(bodyOf('2026-12-02')).not.toContain('Es anterior');
});

test('the cuadre’s own date warns an edit of a movement recorded before it, not a new save', () => {
	expect(bodyOf('2026-12-01', 39)).toContain('Es anterior');
	expect(bodyOf('2026-12-01')).not.toContain('Es anterior');
});
