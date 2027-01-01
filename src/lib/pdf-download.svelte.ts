import { isPartlyPaid, PDF_FALLBACK_MESSAGE, receivablePdfName } from './receivable-print.ts';

export class PdfDownloader {
	error = $state<string | null>(null);
	isBusy = $state(false);

	async download(href: string, fileName: string): Promise<void> {
		if (this.isBusy) {
			return;
		}
		this.isBusy = true;
		this.error = null;
		try {
			const response = await fetch(href);
			if (!response.ok) {
				const body = (await response.json().catch(() => null)) as { message?: string } | null;
				this.error = body?.message ?? PDF_FALLBACK_MESSAGE;
				return;
			}
			const link = document.createElement('a');
			const objectUrl = URL.createObjectURL(await response.blob());
			link.href = objectUrl;
			link.download = fileName;
			link.click();
			setTimeout(() => URL.revokeObjectURL(objectUrl), 10000);
		} catch {
			this.error = PDF_FALLBACK_MESSAGE;
		} finally {
			this.isBusy = false;
		}
	}
}

type PdfReceivable = { id: number; paid: number; balance: number; isVoid: boolean };

export class ReceivablePdf {
	isConfirmOpen = $state(false);
	readonly downloader = new PdfDownloader();
	readonly #getReceivable: () => PdfReceivable;
	readonly #getHref: () => string;

	constructor(getReceivable: () => PdfReceivable, getHref: () => string) {
		this.#getReceivable = getReceivable;
		this.#getHref = getHref;
	}

	ask = (): void => {
		if (isPartlyPaid(this.#getReceivable())) {
			this.isConfirmOpen = true;
		} else {
			this.download();
		}
	};

	download = (): void => {
		this.downloader.download(this.#getHref(), receivablePdfName(this.#getReceivable().id));
	};
}
