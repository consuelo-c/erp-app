import { fail, type RequestEvent } from '@sveltejs/kit';
import { getDb } from './platform';
import { correctOrderStatus } from './services/orders';

export async function correctStatusAction({
	locals,
	params,
	platform,
	request
}: Pick<RequestEvent<{ id: string }>, 'locals' | 'params' | 'platform' | 'request'>) {
	const { status, reason, productsLeft } = Object.fromEntries(await request.formData());
	const result = await correctOrderStatus(
		getDb(platform),
		{ id: params.id, status, reason, productsLeft },
		locals.user
	);
	if (result.ok) {
		return { corrected: true };
	}
	return result.errors.productsLeft
		? fail(400, { productsMessage: result.errors.productsLeft })
		: fail(400, { correctMessage: result.errors.status ?? result.message });
}
