import { error, fail, redirect } from '@sveltejs/kit';
import type { POLICIES } from '$lib/roles';
import { requireRole, type Actor } from './actor';
import { getDb } from './platform';
import type { SaveResult } from './result';
import { getOrderDetail, type OrderDetail } from './services/orders';

type RecordingEvent = {
	locals: { user: Actor | null };
	params: { id: string };
	platform: App.Platform | undefined;
	url: URL;
};

type OrderRecording<Extra extends object> = {
	policy: (typeof POLICIES)[keyof typeof POLICIES];
	orderHref: (id: string) => string;
	keepsSearch: boolean;
	refusalOf: (order: OrderDetail, actor: Actor) => string | null;
	extraOf: (order: OrderDetail) => Extra;
	record: (
		db: D1Database,
		input: unknown,
		actor: Actor | null
	) => Promise<SaveResult<{ id: number }>>;
};

export function orderRecording<Extra extends object>(config: OrderRecording<Extra>) {
	return {
		async load({ locals, params, platform, url }: RecordingEvent) {
			requireRole(locals.user, config.policy);
			const actor = locals.user;
			const order = await getOrderDetail(getDb(platform), params.id, actor);
			if (null === order) {
				error(404, 'Ese pedido no existe');
			}
			if (null !== config.refusalOf(order, actor)) {
				redirect(303, `${config.orderHref(params.id)}${config.keepsSearch ? url.search : ''}`);
			}
			return { order, ...config.extraOf(order) };
		},
		async save({ locals, params, platform, request, url }: RecordingEvent & { request: Request }) {
			requireRole(locals.user, config.policy);
			const values = { ...Object.fromEntries(await request.formData()), order_id: params.id };
			const result = await config.record(getDb(platform), values, locals.user);
			if (!result.ok) {
				return fail(400, { message: result.message, errors: result.errors });
			}
			const query = new URLSearchParams(config.keepsSearch ? url.search : '');
			query.set('pago', String(result.id));
			redirect(303, `${config.orderHref(params.id)}?${query}`);
		}
	};
}
