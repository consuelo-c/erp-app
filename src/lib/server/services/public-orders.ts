// The client's side of an order, with no session: its page through `public_token`, never the
// order's id; a quote's page too, only through its own token. No actor and no writes: a client
// isn't a login, and reads aren't logged.

import { addDays, getInstantDate, getTodaysDate } from '$lib/datetime';
import type { TransportedBy } from '$lib/quotes';
import { publicTokenSchema } from '../public-token';
import { buildMoneyStatement, readMoneyFigures, type MoneyStatement } from './order-money';
import {
	getOrderByToken,
	type DeliveryMethod,
	type Order,
	type OrderStatus,
	type ReturnMethod
} from './orders';
import { toPublicLine, type PublicLine } from './priced-documents';
import { getQuoteByToken } from './quotes';
import { readSettings } from './settings';

/** How many days after its event a client still sees the order. A constant, not a setting. */
export const CLIENT_WINDOW_DAYS = 30;

/** The earliest event a client's page still shows: Bogotá's today less the window. */
export function getClientWindowStart(): string {
	return addDays(getTodaysDate(), -CLIENT_WINDOW_DAYS);
}

/**
 * Exactly what the client's page shows: its «Observaciones para el cliente», and no carrier,
 * delivery or pickup dates, times, notas, list prices, phone or payments.
 */
export type PublicOrder = {
	id: number;
	status: OrderStatus;
	clientName: string;
	eventDate: string;
	rentalDays: number;
	delivery: { method: DeliveryMethod; address_1: string; address_2: string | null };
	pickup: { method: ReturnMethod };
	items: PublicLine[];
	itemsTotal: number;
	discount: number;
	transportCost: number;
	orderTotal: number;
	depositAmount: number;
	/** «Observaciones para el cliente»: written for the client, never the team's notas. */
	observations: string | null;
	/** The deposits net of their refunds: a figure, never the payments one by one. */
	depositHeld: number;
	/** The cuenta de cobro billing it: only its statement row reaches the page, never a link. */
	receivableId: number | null;
	/** The same statement the staff's detail reads: the only reading of the order's money. */
	money: MoneyStatement;
};

function toPublicOrder(
	order: Order,
	{ depositHeld, money }: Pick<PublicOrder, 'depositHeld' | 'money'>
): PublicOrder {
	const { delivery } = order;
	return {
		id: order.id,
		status: order.status,
		clientName: order.client.name,
		eventDate: order.eventDate,
		rentalDays: order.rentalDays,
		// The delivery's method and address only: never its date, time or carrier.
		delivery: {
			method: delivery.method,
			address_1: delivery.address_1,
			address_2: delivery.address_2
		},
		pickup: { method: order.pickup.method },
		items: order.items.map(toPublicLine),
		itemsTotal: order.itemsTotal,
		discount: order.discount,
		transportCost: order.transportCost,
		orderTotal: order.orderTotal,
		depositAmount: order.depositAmount,
		observations: order.observations,
		depositHeld,
		receivableId: order.receivableId,
		money
	};
}

/**
 * The client's page: null for an unknown token, or an event more than
 * `CLIENT_WINDOW_DAYS` past, so a saved link stops showing the order a month after it.
 */
export async function getPublicOrder(db: D1Database, token: unknown): Promise<PublicOrder | null> {
	const order = await getOrderByToken(db, token);
	if (null === order || order.eventDate < getClientWindowStart()) {
		return null;
	}
	const figures = await readMoneyFigures(db, order.id);
	if (null === figures) {
		return null;
	}
	const { depositHeld } = figures;
	return toPublicOrder(order, { depositHeld, money: buildMoneyStatement(figures) });
}

/**
 * The order a client link names, whatever its status or date, for an employee opening it from
 * the client's WhatsApp: the window protects the client's page, not the staff's.
 */
export async function findOrderIdByToken(db: D1Database, token: unknown): Promise<number | null> {
	const parsed = publicTokenSchema.safeParse(token);
	if (!parsed.success) {
		return null;
	}
	const row = await db
		.prepare('select id from orders where public_token = ?')
		.bind(parsed.data)
		.first<{ id: number }>();
	return row?.id ?? null;
}

/**
 * Exactly what «Su cotización» shows, built here and not trimmed in the page: never the phone, the
 * document, `client_id`, the list prices, who created or edited it, or its timeline.
 */
export type PublicQuote = {
	id: number;
	createdOn: string;
	validUntil: string;
	clientName: string;
	eventDate: string | null;
	address1: string | null;
	address2: string | null;
	rentalDays: number;
	items: PublicLine[];
	itemsTotal: number;
	discount: number;
	/** Null is «por acordar»: the total leaves it out. */
	transportCost: number | null;
	/** «Entrega»: who moves the products both ways. */
	transportedBy: TransportedBy;
	quoteTotal: number;
	/** «Observaciones para el cliente»: written for the client, never the team's notas. */
	observations: string | null;
};

/**
 * The client's quote page: null for an unknown token, or a quote that isn't VALID. Renewing an
 * expired quote brings the same link back; a converted one leads to its order instead.
 */
export async function getPublicQuote(db: D1Database, token: unknown): Promise<PublicQuote | null> {
	const quote = await getQuoteByToken(db, token);
	if (null === quote || 'VALID' !== quote.state) {
		return null;
	}
	const { id, validUntil, eventDate, address1, address2, rentalDays, observations } = quote;
	const { itemsTotal, discount, transportCost, transportedBy, quoteTotal } = quote;
	return {
		id,
		createdOn: getInstantDate(quote.createdAt),
		validUntil,
		clientName: quote.client.name,
		eventDate,
		address1,
		address2,
		rentalDays,
		items: quote.items.map(toPublicLine),
		itemsTotal,
		discount,
		transportCost,
		transportedBy,
		quoteTotal,
		observations
	};
}

/**
 * The order's client link token for a CONVERTED quote's link, null for any other: a quote with an
 * `order_id` is converted, whatever its «Válida hasta», and the order's status isn't looked at.
 */
export async function findConvertedOrderToken(
	db: D1Database,
	token: unknown
): Promise<string | null> {
	const parsed = publicTokenSchema.safeParse(token);
	if (!parsed.success) {
		return null;
	}
	const row = await db
		.prepare(
			'select orders.public_token from quotes join orders on orders.id = quotes.order_id where quotes.public_token = ?'
		)
		.bind(parsed.data)
		.first<{ public_token: string }>();
	return row?.public_token ?? null;
}

/** The quote a client link names, in any state, for an employee opening it: they go to its detail. */
export async function findQuoteIdByToken(db: D1Database, token: unknown): Promise<number | null> {
	return (await getQuoteByToken(db, token))?.id ?? null;
}

/** The terms and conditions under the order, as Markdown; empty while there are none. */
export async function getClientTerms(db: D1Database): Promise<string> {
	const { TERMS_CONDITIONS: text } = await readSettings(db, ['TERMS_CONDITIONS']);
	return text;
}

/** The public pages' only contact: `wa.me` with `text` pre-filled. */
export async function getWhatsAppHref(db: D1Database, text: string): Promise<string> {
	const { COMPANY_WHATSAPP: number } = await readSettings(db, ['COMPANY_WHATSAPP']);
	return `https://wa.me/${number}?text=${encodeURIComponent(text)}`;
}
