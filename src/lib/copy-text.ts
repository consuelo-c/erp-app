export type CopyEnvironment = {
	clipboard?: { writeText(text: string): Promise<void> };
	select: (text: string) => boolean;
};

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

export async function copyText(
	text: string,
	env: CopyEnvironment = { clipboard: globalThis.navigator?.clipboard, select: selectAndCopy }
): Promise<void> {
	try {
		if (!env.clipboard) {
			throw new Error('No Clipboard API');
		}
		await env.clipboard.writeText(text);
	} catch {
		if (!env.select(text)) {
			throw new Error('Could not copy');
		}
	}
}
