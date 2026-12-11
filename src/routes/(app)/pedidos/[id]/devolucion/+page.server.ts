import { resolve } from '$app/paths';
import { POLICIES } from '$lib/roles';
import { orderRecording } from '$lib/server/order-recording';
import { recordDepositRefund } from '$lib/server/services/orders';

const recording = orderRecording({
	policy: POLICIES.orders,
	orderHref: (id) => resolve('/(app)/pedidos/[id]', { id }),
	keepsSearch: false,
	refusalOf: (order) => order.allows.refund,
	extraOf: (order) => ({ amount: order.money.depositToReturn }),
	record: recordDepositRefund
});

export const load = recording.load;

export const actions = { default: recording.save };
