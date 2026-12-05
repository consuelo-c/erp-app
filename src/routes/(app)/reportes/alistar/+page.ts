import { error } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import { getTodaysDate } from '$lib/datetime';
import {
	fetchJson,
	loadDispatchCache,
	loadProductsToReadyCache,
	NO_PRODUCTS_TO_READY_CACHE_MESSAGE,
	saveProductsToReadyCache
} from '$lib/offline';
import type { ProductsToReady } from '$lib/server/services/reports';
import type { PageLoad } from './$types';

// As Despachos: rendered in the browser only, so the service worker's shell opens it with no
// network, and a failed fetch falls back to the phone's copy.
export const ssr = false;

// With signal, every load is saved, whatever its range. Without it, the last copy shows whatever
// range was asked, and an order opens only if Despachos' copy can show it (`openOrderIds`). `?texto=`
// filters by product name in the page, so it works on the offline copy too.
export const load: PageLoad = async ({ fetch, url }) => {
	const text = url.searchParams.get('texto') ?? '';
	const href = `${resolve('/(app)/reportes/alistar/datos')}${url.search}`;
	const report = await fetchJson<ProductsToReady>(fetch, href);
	if (null === report) {
		const cache = loadProductsToReadyCache();
		if (null === cache) {
			error(503, NO_PRODUCTS_TO_READY_CACHE_MESSAGE);
		}
		const details = loadDispatchCache(getTodaysDate())?.details ?? {};
		const openOrderIds = Object.keys(details).map(Number);
		return { report: cache.report, capturedAt: cache.capturedAt, openOrderIds, text };
	}
	const capturedAt = Math.floor(Date.now() / 1000);
	saveProductsToReadyCache({ from: report.from, to: report.to, capturedAt, report });
	return { report, capturedAt: null, openOrderIds: null, text };
};
