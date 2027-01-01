const FALLBACK_MESSAGE =
	'No se pudo crear el PDF. Intente de nuevo en unos segundos o use «Imprimir > Guardar como PDF».';

/** Asks the server for a PDF and saves it; a failure leaves the user on the screen with a message. */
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
				this.error = body?.message ?? FALLBACK_MESSAGE;
				return;
			}
			const link = document.createElement('a');
			link.href = URL.createObjectURL(await response.blob());
			link.download = fileName;
			link.click();
			URL.revokeObjectURL(link.href);
		} catch {
			this.error = FALLBACK_MESSAGE;
		} finally {
			this.isBusy = false;
		}
	}
}
