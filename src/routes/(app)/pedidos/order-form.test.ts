import { describe, expect, it } from 'vitest';
import { isOtherProductQuery } from './order-form';

describe('isOtherProductQuery', () => {
	it.each(['otro', 'Otro', 'otro pr', '  ÓTRO producto ', 'otro\tpr'])(
		'puts «Otro producto» first for %j',
		(query) => {
			expect(isOtherProductQuery(query)).toBe(true);
		}
	);

	it.each(['otros', 'p', 'ro', 'producto', ''])('keeps the catalog first for %j', (query) => {
		expect(isOtherProductQuery(query)).toBe(false);
	});
});
