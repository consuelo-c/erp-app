export function toPathnames(entries: { path: string }[]): string[] {
	return entries.map(({ path }) => `/${path}`);
}
