import { resolve } from '$app/paths';
import { POLICIES } from '$lib/roles';
import { orderRecording } from '$lib/server/order-recording';
import { recordCollected } from '$lib/server/services/orders';

const recording = orderRecording({
	policy: POLICIES.orders,
	orderHref: (id) => resolve('/(app)/pedidos/[id]', { id }),
	keepsSearch: false,
	refusalOf: (order) => order.allows.collect,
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
