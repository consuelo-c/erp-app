export function isPartlyPaid(receivable: {
	paid: number;
	balance: number;
	isVoid: boolean;
}): boolean {
	return 0 < receivable.paid && 0 < receivable.balance && !receivable.isVoid;
}
