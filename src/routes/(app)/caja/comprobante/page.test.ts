import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import type { MovementDetail } from '#lib/server/services/cash.ts';
import Page from './+page@.svelte';

const movement = {
	id: 7,
	movementDate: '2026-10-10',
	concept: 'INSTALLMENT',
	amount: 150000,
	method: 'CASH',
	orderId: 1043,
	receivableId: null,
	weekNumber: null,
	employeeName: null,
	payee: null,
	description: null,
	recordedBy: 'ventas',
	recordedAt: 1791640800,
	receiptNumber: 12,
	otherMethod: null,
	bankAccount: null,
	reverses: null,
	reversedBy: null,
	settlement: null,
	holderEmployeeId: null
} satisfies MovementDetail;

const company = {
	COMPANY_NAME: 'Banquetes Consuelo C',
	COMPANY_ADDRESS: 'Calle 38a #79-18, Medellín, Colombia',
	COMPANY_WHATSAPP: '573006113392'
};

test('the receipt prints on a portrait letter page with no margin', () => {
	const data = { receipt: { movement, company, payment: null }, opensCashBook: false };
	const { head, body } = render(Page, { props: { data } as never });
	expect(body).toContain('RECIBO DE CAJA');
	expect(body).toMatch(/print-head__number[^"]*"># 0012</);
	expect(head).toMatch(/@page\s*\{\s*size:\s*letter;\s*margin:\s*0;?\s*\}/);
});

test("the receipt's header reads the company's address and bare WhatsApp, no phone", () => {
	const data = { receipt: { movement, company, payment: null }, opensCashBook: false };
	const { body } = render(Page, { props: { data } as never });
	expect(body).toMatch(
		/<div class="print-small[^"]*">Calle 38a #79-18, Medellín, Colombia · 300 611 3392<\/div>/
	);
});

test("a cuenta's payment prints each order's movement and their total under the cuenta", () => {
	const payment = {
		lines: [
			{ id: 7, orderId: 1043, receiptNumber: 12, amount: 860000 },
			{ id: 8, orderId: 1044, receiptNumber: 13, amount: 500000 }
		],
		total: 1360000
	};
	const receipt = { movement: { ...movement, receivableId: 5 }, company, payment };
	const { head, body } = render(Page, {
		props: { data: { receipt, opensCashBook: true } } as never
	});
	expect(head).toMatch(/Recibo de caja\s+Cuenta de cobro Nº 5 ·/);
	expect(body).toMatch(/print-head__number[^"]*">Cuenta de cobro Nº 5</);
	expect(body).toContain('Pedido #1043 · # 0012');
	expect(body).toContain('Pedido #1043');
	expect(body).toContain('Pedido #1044');
	expect(body).toContain('$1.360.000');
	expect(body).not.toContain('Pedido relacionado');
});
