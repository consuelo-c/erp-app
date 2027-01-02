import { render } from 'svelte/server';
import { expect, test, vi } from 'vitest';
import { withoutComments } from '#lib/test-html.ts';
import Page from './+page.svelte';

vi.mock('$app/state', () => ({ page: { url: new URL('http://localhost/cuentas-de-cobro/1') } }));
vi.mock('#lib/pdf-download.svelte.ts', async (importOriginal) => {
	const original = await importOriginal<typeof import('#lib/pdf-download.svelte.ts')>();
	return {
		...original,
		ReceivablePdf: class extends original.ReceivablePdf {
			constructor(getReceivable: () => never, getHref: () => string) {
				super(getReceivable, getHref);
				this.downloader.isBusy = true;
			}
		}
	};
});

const data = {
	receivable: {
		id: 7,
		isVoid: false,
		total: 100,
		paid: 0,
		balance: 100,
		payments: [],
		orders: [],
		publicToken: null,
		serviceDate: '2026-10-13',
		issueDate: '2026-10-13',
		lastOpenDay: '2026-10-31',
		paymentTerms: 'Contado',
		client: { name: 'Cliente', documentId: null, address: null, phone: null, whatsapp: null },
		allows: { edit: null, payment: null }
	},
	volver: '/cuentas-de-cobro',
	readsCashBook: false,
	envelope: null
};

test('while the PDF is being made, a notice shows and «Descargar PDF» is disabled with its reason', () => {
	const body = withoutComments(render(Page, { props: { data } as never }).body);
	expect(body).toContain('Generando PDF… Puede tardar unos segundos.');
	expect(body).toMatch(
		/<button[^>]*disabled[^>]*>[\s\S]*?Descargar PDF[\s\S]*?<small[^>]*>Generando PDF…<\/small>/
	);
});
