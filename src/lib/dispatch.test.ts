import { expect, test } from 'vitest';
import { receivableLine } from './dispatch';
import type { OrderStatus } from './server/services/orders';

test("the driver hands a billed order's cuenta over until it is delivered, then nothing", () => {
	const line = (status: OrderStatus) => receivableLine({ receivableId: 4794, status });
	for (const status of ['CONFIRMED', 'PICKED', 'OUT_FOR_DELIVERY'] as const) {
		expect(line(status)).toBe('Entregar cuenta de cobro Nº 4794');
	}
	for (const status of ['DELIVERED', 'OUT_FOR_PICKUP', 'COMPLETED', 'CANCELLED'] as const) {
		expect(line(status)).toBeNull();
	}
	expect(receivableLine({ receivableId: null, status: 'CONFIRMED' })).toBeNull();
});
