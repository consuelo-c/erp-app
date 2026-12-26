export function selectedOrderIds(tickedIds: number[], originOrderId: number | null): number[] {
	const others = tickedIds.filter((id) => id !== originOrderId);
	return null === originOrderId ? others : [originOrderId, ...others];
}

export function selectionMoney(
	orders: { id: number; orderTotal: number; balance: number; isCancelled: boolean }[],
	selectedIds: number[]
): { total: number; balance: number } {
	const counted = orders.filter((order) => selectedIds.includes(order.id) && !order.isCancelled);
	return {
		total: counted.reduce((sum, order) => sum + order.orderTotal, 0),
		balance: counted.reduce((sum, order) => sum + order.balance, 0)
	};
}

export function isPaidOrder(order: { balance: number }): boolean {
	return 0 >= order.balance;
}
