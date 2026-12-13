import { error, fail, redirect } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import { typedClockTime } from '$lib/datetime';
import { POLICIES } from '$lib/roles';
import { requireRole } from '$lib/server/actor';
import { getDb } from '$lib/server/platform';
import {
	RESCHEDULE_WARNING_COOKIE,
	rescheduleWarningOptions
} from '$lib/server/reschedule-warning';
import {
	getDespachosAllows,
	getOrderDetail,
	reschedulableTrips,
	rescheduleTrips
} from '$lib/server/services/orders';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params, platform, url }) => {
	requireRole(locals.user, POLICIES.reschedulesTrips);
	const actor = locals.user;
	const order = await getOrderDetail(getDb(platform), params.id, actor);
	if (null === order) {
		error(404, 'Ese pedido no existe');
	}
	if (null !== getDespachosAllows(order, actor).reschedule) {
		redirect(303, `${resolve('/(app)/despachos/[id]', { id: params.id })}${url.search}`);
	}
	return { order, trips: reschedulableTrips(order.status, actor.roles) };
};

type Posted = Awaited<ReturnType<Request['formData']>>;

function postedTrip(formData: Posted, kind: 'delivery' | 'pickup') {
	const date = formData.get(`${kind}_date`);
	if (null === date) {
		return {};
	}
	const clock = {
		hour: String(formData.get(`${kind}_hour`) ?? ''),
		minute: String(formData.get(`${kind}_minute`) ?? ''),
		period: (formData.get(`${kind}_period`) ?? '') as 'am' | 'pm' | ''
	};
	return { [`${kind}_date`]: date, [`${kind}_time`]: typedClockTime(clock) };
}

export const actions: Actions = {
	default: async ({ cookies, locals, params, platform, request, url }) => {
		requireRole(locals.user, POLICIES.reschedulesTrips);
		const formData = await request.formData();
		const input = {
			id: Number(params.id),
			...postedTrip(formData, 'delivery'),
			...postedTrip(formData, 'pickup')
		};
		const result = await rescheduleTrips(getDb(platform), input, locals.user);
		if (!result.ok) {
			return fail(400, { message: result.message, errors: result.errors });
		}
		const detail = resolve('/(app)/despachos/[id]', { id: params.id });
		if (undefined !== result.warning) {
			cookies.set(RESCHEDULE_WARNING_COOKIE, result.warning, rescheduleWarningOptions(detail));
		}
		redirect(303, `${detail}${url.search}`);
	}
};
