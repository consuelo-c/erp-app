export function withoutComments(html: string): string {
	let previous;
	do {
		previous = html;
		html = html.replaceAll(/<!--[^>]*-->/g, '');
	} while (html !== previous);
	return html;
}

export interface SearchFormLayout {
	rows: string[][];
	endsWithSubmit: boolean;
	hasAutoSubmit: boolean;
}

export function searchFormLayout(html: string): SearchFormLayout {
	const form = withoutComments(html).match(/<form class="search-form[\s\S]*?<\/form>/)?.[0] ?? '';
	const rows = form.split(/<div class="search-form__row[^"]*">/).slice(1);
	const labelsOf = (row: string): string[] =>
		[...row.matchAll(/<label[^>]*for="([^"]+)"[^>]*>([^<]+)<\/label>/g)]
			.filter(([, id]) => new RegExp(`<(input|select)[^>]*id="${id}"`).test(row))
			.map(([, , label]) => label.trim());
	return {
		rows: rows.map(labelsOf),
		endsWithSubmit: /<button[^>]*type="submit"[^>]*>[\s\S]*?<\/button>\s*<\/div>\s*<\/form>$/.test(
			form
		),
		hasAutoSubmit: /\s(onchange|oninput)=/.test(form)
	};
}
