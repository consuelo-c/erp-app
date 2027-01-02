import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import type { CashStatement } from '#lib/server/services/cash-handovers.ts';
import { textOf, withoutComments } from '#lib/test-html.ts';
import CashStatementView from './CashStatementView.svelte';

const statement: CashStatement = {
	employeeId: 1,
	anchor: { kind: 'HANDOVER', date: '2026-10-09', counterpart: 'Marta Ríos' },
	opening: 40000,
	lines: [],
	closing: 40000,
	allows: { record: null, count: null, history: null },
	isOwn: true
};

const plain = (body: string) => textOf(withoutComments(body));

test('the starting row says the day and the amount it counts from, under the anchor line', () => {
	const text = plain(render(CashStatementView, { props: { statement, name: 'Juan' } }).body);
	expect(text).toContain('después de su última entrega a Marta Ríos');
	expect(text).toContain('Inicia el Vie 9 oct con $40.000');
	expect(text).not.toContain('Inicio');
});

test('a cuadre anchor reads the same way', () => {
	const counted = { ...statement, anchor: { kind: 'COUNT' as const, date: '2026-10-09' } };
	const text = plain(
		render(CashStatementView, { props: { statement: counted, name: 'Juan' } }).body
	);
	expect(text).toContain('cuadre del Vie 9 oct');
	expect(text).toContain('Inicia el Vie 9 oct con $40.000');
});
