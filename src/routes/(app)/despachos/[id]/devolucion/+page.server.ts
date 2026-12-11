import { resolve } from '$app/paths';
import { POLICIES } from '$lib/roles';
import { orderRecording } from '$lib/server/order-recording';
import { getDespachosAllows, recordDepositRefund } from '$lib/server/services/orders';

const recording = orderRecording({
	policy: POLICIES.recordsPayments,
	orderHref: (id) => resolve('/(app)/despachos/[id]', { id }),
	keepsSearch: true,
	refusalOf: (order, actor) => getDespachosAllows(order, actor).refund,
	extraOf: (order) => ({ amount: order.money.depositToReturn }),
	record: recordDepositRefund
});

export const load = recording.load;

export const actions = { default: recording.save };
