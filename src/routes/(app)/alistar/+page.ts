import { error } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import {
	fetchJson,
	loadProductsToReadyCache,
	NO_PRODUCTS_TO_READY_CACHE_MESSAGE,
	saveProductsToReadyCache
} from '#lib/offline.ts';
import type { ProductsToReady } from '#lib/server/services/reports.ts';
import type { PageLoad } from './$types';

export const ssr = false;

export const load: PageLoad = async ({ fetch, url }) => {
	const text = url.searchParams.get('texto') ?? '';
	const href = `${resolve('/(app)/alistar/datos')}${url.search}`;
	const report = await fetchJson<ProductsToReady>(fetch, href);
	if (null === report) {
		const cache = loadProductsToReadyCache();
		if (null === cache) {
			error(503, NO_PRODUCTS_TO_READY_CACHE_MESSAGE);
		}
		return { report: cache.report, capturedAt: cache.capturedAt, text };
	}
	const capturedAt = Math.floor(Date.now() / 1000);
	saveProductsToReadyCache({ from: report.from, to: report.to, capturedAt, report });
	return { report, capturedAt: null, text };
};
