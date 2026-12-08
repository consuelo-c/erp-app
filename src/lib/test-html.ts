export function withoutComments(html: string): string {
	let previous;
	do {
		previous = html;
		html = html.replaceAll(/<!--[^>]*-->/g, '');
	} while (html !== previous);
	return html;
}
