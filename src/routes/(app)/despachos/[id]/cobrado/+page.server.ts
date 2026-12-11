import { resolve } from '$app/paths';
import { POLICIES } from '$lib/roles';
import { orderRecording } from '$lib/server/order-recording';
import { getDespachosAllows, recordCollected } from '$lib/server/services/orders';

const recording = orderRecording({
	policy: POLICIES.recordsPayments,
	orderHref: (id) => resolve('/(app)/despachos/[id]', { id }),
	keepsSearch: true,
	refusalOf: (order, actor) => getDespachosAllows(order, actor).collect,
	extraOf: (order) => ({
		amount: order.money.toCollect,
		owed: {
			installment: order.money.concepts.INSTALLMENT.pending,
			deposit: order.money.toCollect - order.money.concepts.INSTALLMENT.pending
		}
	}),
	record: recordCollected
});

export const load = recording.load;

export const actions = { default: recording.save };
