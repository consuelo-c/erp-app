import { error } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import { getTodaysDate } from '#lib/datetime.ts';
import { fetchJson, loadDispatchCache, NO_CACHE_MESSAGE } from '#lib/offline.ts';
import type { Incident } from '#lib/server/services/incidents.ts';
import type { DespachosAllows, OrderDetail } from '#lib/server/services/orders.ts';
import type { PageLoad } from './$types';

export const ssr = false;

type Detail = {
	order: OrderDetail;
	incidents: Incident[] | null;
	allows: DespachosAllows;
	envelope: { amount: number; employeeId: number } | null;
	warning: string | null;
};

export const load: PageLoad = async ({ fetch, params, url }) => {
	const pago = url.searchParams.get('pago');
	const detail = resolve('/(app)/despachos/[id]/detalle', { id: params.id });
	const href = null === pago ? detail : `${detail}?${new URLSearchParams({ pago })}`;
	const fetched = await fetchJson<Detail>(fetch, href);
	if (null !== fetched) {
		return { ...fetched, capturedAt: null };
	}
	const cache = loadDispatchCache(getTodaysDate());
	const order = cache?.details[params.id];
	if (null === cache || undefined === order) {
		error(503, NO_CACHE_MESSAGE);
	}
	return {
		order,
		incidents: null,
		envelope: null,
		warning: null,
		allows: cache.allows?.[params.id] ?? null,
		capturedAt: cache.capturedAt
	};
};
