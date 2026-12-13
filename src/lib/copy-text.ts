export type CopyEnvironment = {
	clipboard?: { writeText(text: string): Promise<void> };
	select: (text: string) => boolean;
};

/** Select-and-copy through a throwaway textarea, for browsers without the Clipboard API. */
function selectAndCopy(text: string): boolean {
	const area = document.createElement('textarea');
	area.value = text;
	area.setAttribute('readonly', '');
	area.style.position = 'fixed';
	area.style.opacity = '0';
	document.body.appendChild(area);
	area.select();
	area.setSelectionRange(0, text.length);
	try {
		return document.execCommand('copy');
	} catch {
		return false;
	} finally {
		area.remove();
	}
}

/** Copies `text`; true when it got copied. */
export async function copyText(
	text: string,
	env: CopyEnvironment = { clipboard: globalThis.navigator?.clipboard, select: selectAndCopy }
): Promise<boolean> {
	if (env.clipboard) {
		try {
			await env.clipboard.writeText(text);
			return true;
		} catch {
			// denied or unavailable (insecure context): fall through
		}
	}
	return env.select(text);
}
