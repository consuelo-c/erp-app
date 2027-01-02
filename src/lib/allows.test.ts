import { expect, test } from 'vitest';
import { allowedAction, ROLE_REFUSED } from './allows';

const action = { label: 'Editar', icon: 'edit', group: 'edit', href: '/pedidos/1/editar' } as const;

test('an allowed item stays as it is', () => {
	expect(allowedAction(action, null)).toBe(action);
});

test('a state reason greys the item with the reason', () => {
	expect(allowedAction(action, 'Un pedido cancelado no se puede editar.')).toEqual({
		...action,
		disabled: true,
		reason: 'Un pedido cancelado no se puede editar.'
	});
});

test('a role refusal hides the item', () => {
	expect(allowedAction(action, ROLE_REFUSED)).toBe(false);
});

test('a role refusal greys the item with its reason when the caller asks to show it', () => {
	expect(allowedAction(action, ROLE_REFUSED, { showRefused: true })).toEqual({
		...action,
		disabled: true,
		reason: ROLE_REFUSED
	});
	expect(allowedAction(action, null, { showRefused: true })).toBe(action);
});
