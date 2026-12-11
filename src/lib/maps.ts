export function mapsHref(address: string): string {
	return `https://www.google.com/maps/search/?api=1&${new URLSearchParams({ query: address })}`;
}
