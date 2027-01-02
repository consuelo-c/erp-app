export function withoutComments(html: string): string {
	let previous;
	do {
		previous = html;
		html = html.replaceAll(/<!--[^>]*-->/g, '');
	} while (html !== previous);
	return html;
}

export function textOf(html: string): string {
	return html
		.replaceAll(/<[^>]+>/g, ' ')
		.replaceAll(/\s+/g, ' ')
		.trim();
}

export function linkTexts(html: string, href: string): string[] {
	const escaped = href.replaceAll(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`);
	const links = html.matchAll(
		new RegExp(`<a[^>]*href="${escaped}(?:\\?[^"]*)?"[^>]*>([\\s\\S]*?)</a>`, 'g')
	);
	return [...links].map(([, inner]) => textOf(inner));
}

export interface SearchFormLayout {
	rows: string[][];
	endsWithSubmit: boolean;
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
		)
	};
}

export const FORM_IS_NOVALIDATE = /<form[^>]*\snovalidate/;

export const BANNER_FIRST =
	/<form[^>]*>\s*<div[^>]*data-form-banner[^>]*>\s*<div class="notice notice--error[^"]*"[^>]*>/;

export { CHECK_FIELDS } from './check-fields';
