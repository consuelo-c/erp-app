/** Rendered HTML without Svelte's `<!--…-->` markers, removed until none is left; tests only. */
export function withoutComments(html: string): string {
	let previous;
	do {
		previous = html;
		html = html.replaceAll(/<!--[^>]*-->/g, '');
	} while (html !== previous);
	return html;
}
