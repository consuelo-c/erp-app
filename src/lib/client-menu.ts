import { holdsAnyRole, POLICIES, type Role } from '#lib/roles.ts';

export type ClientMenuItem = { label: string; href: string | null; disabled: boolean };

export type ClientLinks = {
	quoteId: number | null;
	orderId: number | null;
	receivableId: number | null;
};

type OrderLink = { orderId: number; quoteId: number | null };

function item(label: string, href: string | null, isAllowed: boolean): ClientMenuItem {
	const enabled = null !== href && isAllowed;
	return { label, href: enabled ? href : null, disabled: !enabled };
}

function orderItems(
	{ orderId, quoteId }: { orderId: number | null; quoteId: number | null },
	roles: readonly Role[],
	suffix: string
): ClientMenuItem[] {
	const canQuotes = holdsAnyRole(roles, POLICIES.quotes);
	const canOrders = holdsAnyRole(roles, POLICIES.orders);
	return [
		item(
			`Ir a la cotización${suffix}`,
			null === quoteId ? null : `/cotizaciones/${quoteId}`,
			canQuotes
		),
		item(`Ir al pedido${suffix}`, null === orderId ? null : `/pedidos/${orderId}`, canOrders),
		item(`Ir al despacho${suffix}`, null === orderId ? null : `/despachos/${orderId}`, true)
	];
}

function receivableItem(receivableId: number | null, roles: readonly Role[]): ClientMenuItem {
	return item(
		'Ir a la cuenta de cobro',
		null === receivableId ? null : `/cuentas-de-cobro/${receivableId}`,
		holdsAnyRole(roles, POLICIES.receivables)
	);
}

export function clientMenu(links: ClientLinks, roles: readonly Role[]): ClientMenuItem[] {
	return [...orderItems(links, roles, ''), receivableItem(links.receivableId, roles)];
}

export function clientMenuForOrders(
	{ orders, receivableId }: { orders: OrderLink[]; receivableId: number | null },
	roles: readonly Role[]
): ClientMenuItem[] {
	return [
		...orders.flatMap((order) => orderItems(order, roles, ` ${order.orderId}`)),
		receivableItem(receivableId, roles)
	];
}
