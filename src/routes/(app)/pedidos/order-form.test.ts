import { describe, expect, it } from 'vitest';
import { leadsWithOtherProduct } from './order-form';

describe('leadsWithOtherProduct', () => {
	it.each(['otro', 'Otro', 'otro pr', '  ÓTRO producto '])(
		'puts «Otro producto» first for %j',
		(query) => {
			expect(leadsWithOtherProduct(query)).toBe(true);
		}
	);

	it.each(['otros', 'p', 'ro', 'producto', ''])('keeps the catalog first for %j', (query) => {
		expect(leadsWithOtherProduct(query)).toBe(false);
	});
});
