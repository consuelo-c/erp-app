import { expect, test } from 'vitest';
import type { Actor } from '#lib/server/actor.ts';
import { createFixture, SALES } from '#lib/server/db/fixture.ts';
import { useTestEnvironment } from '#lib/server/test-workers.ts';
import { cancelOrder } from '#lib/server/services/orders.ts';
import { issueReceivable } from '#lib/server/services/receivables.ts';
import { load } from './+page.server';

async function billableOrder() {
	const fixture = createFixture();
	useTestEnvironment({ DB: fixture.db });
	const client = await fixture.contact({
		full_name: 'Postobón S.A.',
		phone: '310 442 8890',
		document_id: '8909039395'
	});
	const product = await fixture.product({ name: 'Silla Tiffany dorada', rental_price: '2500' });
	const id = await fixture.order({
		client_id: client,
		order_items: [{ product_id: product, qty: 10, unit_price: 2500 }]
	});
	await fixture.payment(id, { amount: '10.000' });
	return { db: fixture.db, id };
}

function loadAs(db: D1Database, id: number, user: Actor) {
	const event = {
		locals: { user },
		params: { id: String(id) },
		url: new URL('http://localhost/')
	};
	return load(event as never) as Promise<{ order: { allows: { receivable: string | null } } }>;
}

test('SALES is offered «Emitir cuenta de cobro» on a partly paid CONFIRMED order, and refused once billed', async () => {
	const { db, id } = await billableOrder();
	expect((await loadAs(db, id, SALES)).order.allows.receivable).toBeNull();
	const issued = await issueReceivable(db, { orders: [id], payment_terms: 'Contado' }, SALES);
	expect(issued).toMatchObject({ ok: true });
	expect((await loadAs(db, id, SALES)).order.allows.receivable).toMatch(/^Este pedido ya está en/);
});

test('a CANCELLED order is refused «Emitir cuenta de cobro» with its reason', async () => {
	const { db, id } = await billableOrder();
	const cancelled = await cancelOrder(db, { id, reason: 'El cliente canceló' }, SALES);
	expect(cancelled).toMatchObject({ ok: true });
	expect((await loadAs(db, id, SALES)).order.allows.receivable).toBe(
		'Un pedido cancelado no va en una cuenta de cobro.'
	);
});
