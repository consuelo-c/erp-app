import { fail, type RequestEvent } from '@sveltejs/kit';
import { getDb } from './platform';
import { correctOrderStatus } from './services/orders';

export async function correctStatusAction({
	locals,
	params,
	platform,
	request
}: Pick<RequestEvent<{ id: string }>, 'locals' | 'params' | 'platform' | 'request'>) {
	const { status, reason } = Object.fromEntries(await request.formData());
	const result = await correctOrderStatus(
		getDb(platform),
		{ id: params.id, status, reason },
		locals.user
	);
	return result.ok
		? { corrected: true }
		: fail(400, { correctMessage: result.errors.status ?? result.message });
}
