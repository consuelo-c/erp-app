import { error } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import { getTodaysDate } from '$lib/datetime';
import { fetchJson, loadDispatchCache, NO_CACHE_MESSAGE } from '$lib/offline';
import type { OrderPaymentConcept } from '$lib/orders';
import type { Incident } from '$lib/server/services/incidents';
import type { DespachosAllows, OrderDetail } from '$lib/server/services/orders';
import type { PageLoad } from './$types';

export const ssr = false;

type Detail = {
	order: OrderDetail;
	incidents: Incident[] | null;
	paymentConcepts: OrderPaymentConcept[] | null;
	allows: DespachosAllows;
};

export const load: PageLoad = async ({ fetch, params }) => {
	const href = resolve('/(app)/despachos/[id]/detalle', { id: params.id });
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
		paymentConcepts: null,
		allows: cache.allows?.[params.id] ?? null,
		capturedAt: cache.capturedAt
	};
};
