import { fold } from '$lib/format';

export const OTHER_PRODUCT = 'Otro producto';

/**
 * Whether the products picker's query asks for «Otro producto» by its first word: then it leads the
 * results, so Enter adds it even if a catalog name also contains «otro».
 */
export function isOtherProductQuery(query: string): boolean {
	return /^otro(\s|$)/.test(fold(query).trim());
}

/**
 * A search's results by keyboard: the up and down arrows move the focus from the search into its
 * results and through them, and up from the first goes back to the search.
 */
export function moveThroughResults(
	event: KeyboardEvent,
	search: HTMLElement | null,
	results: Iterable<HTMLElement>
): void {
	if ('ArrowDown' !== event.key && 'ArrowUp' !== event.key) {
		return;
	}
	event.preventDefault();
	const stops = [search, ...results].filter((stop) => null !== stop);
	const at = stops.indexOf(document.activeElement as HTMLElement);
	const step = 'ArrowDown' === event.key ? 1 : -1;
	stops[Math.min(Math.max(at + step, 0), stops.length - 1)]?.focus();
}
