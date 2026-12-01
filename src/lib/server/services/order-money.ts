// An order's money, read in SQL: the fragments the reads that select over `orders` use. The concept
// list of a client's installments is written here and nowhere else.

/** A client's installments and their refunds: the cuenta de cobro's detail lists them by these too. */
export const INSTALLMENT_CONCEPTS_SQL = `('INSTALLMENT', 'INSTALLMENT_REFUND')`;

/** Over `orders` in the caller's query: its installments net of their refunds. */
export const NET_INSTALLMENTS_SQL = `coalesce((select sum(amount) from cash_movements
	where entity_type = 'ORDER' and entity_id = orders.id
	and concept in ${INSTALLMENT_CONCEPTS_SQL}), 0)`;

/** What the client still owes: the total less its installments and their refunds. */
export const BALANCE_DUE_SQL = `order_total - ${NET_INSTALLMENTS_SQL}`;

/** What the client left as a guarantee and hasn't been given back: held, never income. */
export const DEPOSIT_HELD_SQL = `coalesce((select sum(amount) from cash_movements
	where entity_type = 'ORDER' and entity_id = orders.id
	and concept in ('SECURITY_DEPOSIT', 'DEPOSIT_REFUND')), 0)`;

/**
 * «Cobrado por novedades»: the damage charges' net, offsets included. Apart from the rental's money:
 * never in Pagado, Saldo or what the client is owed. A charge kept from the deposit already lowered
 * the deposit held through its paired refund.
 */
export const DAMAGE_CHARGED_SQL = `coalesce((select sum(amount) from cash_movements
	where entity_type = 'ORDER' and entity_id = orders.id and concept = 'DAMAGE_CHARGE'), 0)`;
