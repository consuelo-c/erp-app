import { bindings, defineConfig } from 'cf/config';

export default defineConfig({
	accountId: 'd3898719718f3c05aa6c5bb85a15ea95',
	worker: {
		name: 'consueloc-erp',
		compatibilityDate: '2026-09-29',
		workersDev: false,
		previewUrls: false,
		env: {
			DB: bindings.d1({ name: 'consueloc-erp-db', id: '0af29ce1-8c74-466c-878f-9ad7d3371a00' }),
			BUCKET: bindings.r2({ name: 'consueloc-erp-arch' }),
			BROWSER: bindings.browser(),
			ADMIN_PASSWORD: bindings.secret(),
			PASSWORD_PEPPER: bindings.secret()
		}
	}
});
