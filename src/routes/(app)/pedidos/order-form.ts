import { fold } from '#lib/format.ts';

export const OTHER_PRODUCT = 'Otro producto';

export function isOtherProductQuery(query: string): boolean {
	return /^otro(\s|$)/.test(fold(query).trim());
}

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
