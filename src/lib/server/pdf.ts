import { getBrowser } from './platform';

const RENDER_TIMEOUT_MS = 45000;

export async function renderPdf(url: string): Promise<ArrayBuffer> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	const timeout = new Promise<never>((_resolve, reject) => {
		timer = setTimeout(() => reject(new Error('Browser Rendering timed out')), RENDER_TIMEOUT_MS);
	});
	try {
		const response = await Promise.race([
			getBrowser().quickAction('pdf', {
				url,
				gotoOptions: { waitUntil: 'networkidle0', timeout: 30000 },
				pdfOptions: {
					format: 'letter',
					printBackground: true,
					preferCSSPageSize: true,
					margin: { top: '0', right: '0', bottom: '0', left: '0' }
				}
			}),
			timeout
		]);
		if (!response.ok) {
			throw new Error(`Browser Rendering answered ${response.status}`);
		}
		return await response.arrayBuffer();
	} finally {
		clearTimeout(timer);
	}
}
