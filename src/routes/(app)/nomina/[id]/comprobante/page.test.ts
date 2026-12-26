import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import { DEDUCTION_LABELS, EARNING_LABELS } from '#lib/labels.ts';
import Page from './+page@.svelte';

const receipt = {
	draft: {
		employeeId: 3,
		runId: 7,
		weekNumber: 41,
		paymentDate: '2026-10-10',
		earnings: [],
		deductions: [],
		totalEarnings: 0,
		totalDeductions: 0,
		netPay: 0
	},
	payment: {
		employeeName: 'Andrés Felipe Gómez',
		employeeIdNumber: '1036612345',
		employeePosition: null,
		preparedBy: 'gerente',
		method: 'TRANSFER',
		receiptNumber: 14
	},
	company: {
		COMPANY_NAME: 'Banquetes Consuelo C',
		COMPANY_ADDRESS: 'Calle 38a #79-18, Medellín, Colombia',
		COMPANY_WHATSAPP: '573006113392'
	},
	periodStart: '2026-10-05',
	periodEnd: '2026-10-11',
	extraHours: { start: '2026-09-28', end: '2026-10-04' }
};

test('the toolbar offers «Volver» and «Imprimir», and the sheet prints unturned', () => {
	const { head, body } = render(Page, { props: { data: { receipt } } as never });
	expect(body).toMatch(/Volver a la liquidación[\s\S]*Imprimir/);
	expect(body).toContain('href="/nomina/7"');
	expect(body).not.toContain('Vertical');
	expect(head).not.toContain('page-orientation');
});

test('the slip prints no «Horas extras» nor the company name, and numbers itself «1 de 1»', () => {
	const { body } = render(Page, { props: { data: { receipt } } as never });
	expect(body).not.toContain('Horas extras');
	expect(body).not.toMatch(/<div class="print-small[^"]*">Banquetes Consuelo C</);
	expect(body).toContain('1 de 1');
});

test('the slip prints on a portrait letter page with no margin', () => {
	const { head } = render(Page, { props: { data: { receipt } } as never });
	expect(head).toMatch(/@page\s*\{\s*size:\s*letter;\s*margin:\s*0;?\s*\}/);
});

test("the slip's header reads the company's address and bare WhatsApp, no phone", () => {
	const { body } = render(Page, { props: { data: { receipt } } as never });
	expect(body).toMatch(
		/<div class="print-small[^"]*">Calle 38a #79-18, Medellín, Colombia · 300 611 3392<\/div>/
	);
});

test('a slip stored before recargo festivo prints without its rows; one with them prints them', () => {
	const line = (concept: string, qty: number, amount: number) => ({
		concept,
		qty,
		derivedQty: null,
		amount
	});
	const older = {
		...receipt,
		draft: { ...receipt.draft, earnings: [line('DAYS_WORKED', 6, 350181)] }
	};
	expect(render(Page, { props: { data: { receipt: older } } as never }).body).not.toContain(
		'Recargo festivo'
	);
	const newer = {
		...receipt,
		draft: { ...receipt.draft, earnings: [line('HOLIDAY_SURCHARGE', 2, 31683)] }
	};
	expect(render(Page, { props: { data: { receipt: newer } } as never }).body).toContain(
		'Recargo festivo'
	);
});

test('a slip with every earnings and deductions row prints them all, then the signature and «Elaboró»', () => {
	const earnings = Object.keys(EARNING_LABELS).map((concept) => ({
		concept,
		qty: 1,
		derivedQty: null,
		amount: 1000
	}));
	const deductions = Object.keys(DEDUCTION_LABELS).map((concept) => ({
		concept,
		amount: 500,
		description: 'OTHER' === concept ? 'Uniforme' : null
	}));
	const full = { ...receipt, draft: { ...receipt.draft, earnings, deductions } };
	const { body } = render(Page, { props: { data: { receipt: full } } as never });
	expect(earnings).toHaveLength(11);
	for (const label of [...Object.values(EARNING_LABELS), ...Object.values(DEDUCTION_LABELS)]) {
		expect(body).toContain(label);
	}
	expect(body).toMatch(/Total deducciones[\s\S]*Firma del trabajador[\s\S]*Elaboró: gerente/);
});

test('the slip prints no notas', () => {
	const note = {
		id: 1,
		text: 'Se le prestaron $50.000',
		author: 'gerente',
		createdAt: 1791640800,
		editedAt: null,
		canChange: true
	};
	const noted = { ...receipt, draft: { ...receipt.draft, runId: 1, notes: [note] } };
	const { body } = render(Page, { props: { data: { receipt: noted } } as never });
	expect(body).not.toContain('Se le prestaron');
	expect(body).not.toContain('Notas');
});

test("the slip shows the movement's comprobante de egreso number under «Fecha de pago», without the method", () => {
	const { body } = render(Page, { props: { data: { receipt } } as never });
	expect(body).toMatch(/Fecha de pago[\s\S]*Comprobante de egreso #[\s\S]*0014[\s\S]*Periodo/);
	expect(body).not.toContain('Transferencia');
});

test('the slip prints quantities with a decimal comma', () => {
	const slip = {
		...receipt,
		draft: {
			...receipt.draft,
			earnings: [{ concept: 'DAYS_WORKED', qty: 7.25, derivedQty: 7.25, amount: 100000 }]
		}
	};
	const { body } = render(Page, { props: { data: { receipt: slip } } as never });
	expect(body).toContain('7,25 h');
});
