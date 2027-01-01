const NOTICE_MS = 3000;

export class LinkCopier {
	notice = $state<string | null>(null);
	#timer: ReturnType<typeof setTimeout> | undefined;

	async copy(href: string): Promise<void> {
		try {
			await navigator.clipboard.writeText(href);
			this.notice = 'Enlace copiado';
		} catch {
			this.notice = 'No se pudo copiar el enlace';
		}
		clearTimeout(this.#timer);
		this.#timer = setTimeout(() => (this.notice = null), NOTICE_MS);
	}
}
