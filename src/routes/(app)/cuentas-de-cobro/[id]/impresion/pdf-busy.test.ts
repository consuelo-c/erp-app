import { render } from 'svelte/server';
import { expect, test, vi } from 'vitest';
import { withoutComments } from '#lib/test-html.ts';
import Page from './+page@.svelte';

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
	printout: {
		id: 4794,
		serviceDate: '2026-10-13',
		paymentTerms: 'Contado',
		client: {
			contactId: 7,
			name: 'Cliente',
			phone: null,
			whatsapp: null,
			documentId: null,
			address: null
		},
		orders: [],
		total: 0,
		paid: 0,
		balance: 0,
		isVoid: true,
		signature: '',
		company: { COMPANY_NAME: 'Banquetes', COMPANY_ADDRESS: '', COMPANY_WHATSAPP: '' }
	}
};

test('while the PDF is being made, a notice shows and the «Descargar PDF» button is disabled', () => {
	const body = withoutComments(render(Page, { props: { data } as never }).body);
	expect(body).toContain('Generando PDF… Puede tardar unos segundos.');
	expect(body).toMatch(/<button[^>]*disabled[^>]*>\s*Descargar PDF/);
});
