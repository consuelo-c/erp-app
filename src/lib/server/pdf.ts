import { getBrowser } from './platform';

/** Renders a page as a letter-size PDF with Cloudflare Browser Rendering. Throws if it can't. */
export async function renderPdf(url: string): Promise<ArrayBuffer> {
	const response = await getBrowser().quickAction('pdf', {
		url,
		gotoOptions: { waitUntil: 'networkidle0', timeout: 30000 },
		pdfOptions: {
			format: 'letter',
			printBackground: true,
			preferCSSPageSize: true,
			margin: { top: '0', right: '0', bottom: '0', left: '0' }
		}
	});
	if (!response.ok) {
		throw new Error(`Browser Rendering answered ${response.status}`);
	}
	return response.arrayBuffer();
}
