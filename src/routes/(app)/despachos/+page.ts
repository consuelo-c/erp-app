import { error } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import { getTodaysDate } from '$lib/datetime';
import { fetchJson, loadDispatchCache, NO_CACHE_MESSAGE, saveDispatchCache } from '$lib/offline';
import type { DispatchDay } from '$lib/server/services/dispatch';
import type { DespachosAllows, OrderDetail } from '$lib/server/services/orders';
import type { PageLoad } from './$types';

export const ssr = false;

type Day = {
	day: DispatchDay;
	details: Record<string, OrderDetail> | null;
	allows: Record<string, DespachosAllows> | null;
};

export const load: PageLoad = async ({ fetch, url }) => {
	const fetched = await fetchJson<Day>(fetch, `${resolve('/despachos/dia')}${url.search}`);
	if (null === fetched) {
		const cache = loadDispatchCache(getTodaysDate());
		if (null === cache) {
			error(503, NO_CACHE_MESSAGE);
		}
		return { day: cache.day, capturedAt: cache.capturedAt };
	}
	const { day, details, allows } = fetched;
	if (null !== details) {
		const capturedAt = Math.floor(Date.now() / 1000);
		saveDispatchCache({ date: day.today, capturedAt, day, details, allows: allows ?? {} });
	}
	return { day, capturedAt: null };
};
