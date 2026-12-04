import { fold } from '$lib/format';

/**
 * Whether «Otro producto» leads the products picker's results: once the query starts with the whole
 * word «otro», what's typed is the other product, even if a catalog name also contains it.
 */
export function leadsWithOtherProduct(query: string): boolean {
	const folded = fold(query).trim();
	return 'otro' === folded || folded.startsWith('otro ');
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
