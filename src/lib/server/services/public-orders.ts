// The client's side of an order, with no session: its page through `public_token`, never the
// order's id; a quote's page too, only through its own token. No actor and no writes: a client
// isn't a login, and reads aren't logged.

import { addDays, getInstantDate, getTodaysDate } from '$lib/datetime';
import type { TransportedBy } from '$lib/quotes';
import { publicTokenSchema } from '../public-token';
import {
	BALANCE_DUE_SQL,
	DAMAGE_CHARGED_SQL,
	DEPOSIT_HELD_SQL,
	readMoneyStatement,
	type MoneyStatement
} from './order-money';
import {
	clientAttributesSchema,
	deliveryAttributesSchema,
	ORDER_RECEIVABLE_BALANCE_SQL,
	orderItemsSchema,
	OWED_TO_CLIENT_SQL,
	pickupAttributesSchema,
	type DeliveryMethod,
	type OrderItem,
	type OrderStatus,
	type ReturnMethod
} from './orders';
import { SELECT_QUOTE, toQuote, type QuoteRow } from './quotes';
import { readSettings } from './settings';

/** How many days after its event a client still sees the order. A constant, not a setting. */
export const CLIENT_WINDOW_DAYS = 30;

/** The earliest event a client's page still shows: Bogotá's today less the window. */
export function getClientWindowStart(): string {
	return addDays(getTodaysDate(), -CLIENT_WINDOW_DAYS);
}

type PublicItem = Pick<OrderItem, 'name' | 'qty' | 'unit_price' | 'line_total'>;

/**
 * Exactly what the client's page shows: no carrier, delivery or pickup dates, times, notes, list
 * prices, phone or payments.
 */
export type PublicOrder = {
	id: number;
	status: OrderStatus;
	clientName: string;
	eventDate: string;
	rentalDays: number;
	delivery: { method: DeliveryMethod; address_1: string; address_2: string | null };
	pickup: { method: ReturnMethod };
	items: PublicItem[];
	itemsTotal: number;
	discount: number;
	transportCost: number;
	orderTotal: number;
	depositAmount: number;
	/** The deposits net of their refunds: a figure, never the payments one by one. */
	depositHeld: number;
	paid: number;
	balanceDue: number;
	/** «Cobrado por novedades»: a figure, apart from Pagado and Saldo. */
	damageCharged: number;
	/** What the company holds for the client, as the staff's detail reads it: a figure only. */
	owedToClient: number;
	/** The cuenta de cobro billing it: only its balance line reaches the page, never a link. */
	receivableId: number | null;
	receivableBalance: number | null;
	/** The same statement the staff's detail reads. */
	money: MoneyStatement;
};

type PublicOrderRow = {
	id: number;
	status: OrderStatus;
	event_date: string;
	rental_days: number;
	client_attributes: string;
	delivery_attributes: string;
	pickup_attributes: string;
	order_items: string;
	items_total: number;
	discount: number;
	transport_cost: number;
	order_total: number;
	deposit_amount: number;
	deposit_held: number;
	balance_due: number;
	damage_charged: number;
	owed_to_client: number;
	receivable_id: number | null;
	receivable_balance: number | null;
};

// A line as the client's paper prints it: never the list price.
function toPublicItem(item: OrderItem): PublicItem {
	return {
		name: item.name,
		qty: item.qty,
		unit_price: item.unit_price,
		line_total: item.line_total
	};
}

// The delivery's method and address only: never its date, time, carrier or notes.
function toPublicDelivery(row: PublicOrderRow): PublicOrder['delivery'] {
	const delivery = deliveryAttributesSchema.parse(JSON.parse(row.delivery_attributes));
	return { method: delivery.method, address_1: delivery.address_1, address_2: delivery.address_2 };
}

function toPublicOrder(row: PublicOrderRow, money: MoneyStatement): PublicOrder {
	const { method: pickupMethod } = pickupAttributesSchema.parse(JSON.parse(row.pickup_attributes));
	return {
		id: row.id,
		status: row.status,
		clientName: clientAttributesSchema.parse(JSON.parse(row.client_attributes)).name,
		eventDate: row.event_date,
		rentalDays: row.rental_days,
		delivery: toPublicDelivery(row),
		pickup: { method: pickupMethod },
		items: orderItemsSchema.parse(JSON.parse(row.order_items)).map(toPublicItem),
		itemsTotal: row.items_total,
		discount: row.discount,
		transportCost: row.transport_cost,
		orderTotal: row.order_total,
		depositAmount: row.deposit_amount,
		depositHeld: row.deposit_held,
		paid: row.order_total - row.balance_due,
		balanceDue: row.balance_due,
		damageCharged: row.damage_charged,
		owedToClient: row.owed_to_client,
		receivableId: row.receivable_id,
		receivableBalance: row.receivable_balance,
		money
	};
}

/**
 * The client's page: null for an unknown token, or an event more than
 * `CLIENT_WINDOW_DAYS` past, so a saved link stops showing the order a month after it.
 */
export async function getPublicOrder(db: D1Database, token: unknown): Promise<PublicOrder | null> {
	const parsed = publicTokenSchema.safeParse(token);
	if (!parsed.success) {
		return null;
	}
	const row = await db
		.prepare(
			`select id, status, event_date, rental_days, client_attributes, delivery_attributes,
			pickup_attributes, order_items, items_total, discount, transport_cost, order_total,
			deposit_amount, ${DEPOSIT_HELD_SQL} as deposit_held, ${BALANCE_DUE_SQL} as balance_due,
			${DAMAGE_CHARGED_SQL} as damage_charged, ${OWED_TO_CLIENT_SQL} as owed_to_client, receivable_id,
			${ORDER_RECEIVABLE_BALANCE_SQL} as receivable_balance
			from orders where public_token = ? and event_date >= ?`
		)
		.bind(parsed.data, getClientWindowStart())
		.first<PublicOrderRow>();
	if (null === row) {
		return null;
	}
	const money = await readMoneyStatement(db, row.id);
	return null === money ? null : toPublicOrder(row, money);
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
	items: PublicItem[];
	itemsTotal: number;
	discount: number;
	/** Null is «por acordar»: the total leaves it out. */
	transportCost: number | null;
	/** «Entrega»: who moves the products both ways. */
	transportedBy: TransportedBy;
	quoteTotal: number;
	notes: string | null;
};

async function findQuoteByToken(db: D1Database, token: unknown) {
	const parsed = publicTokenSchema.safeParse(token);
	if (!parsed.success) {
		return null;
	}
	const row = await db
		.prepare(`${SELECT_QUOTE} where public_token = ?`)
		.bind(parsed.data)
		.first<QuoteRow>();
	return null === row ? null : toQuote(row);
}

/**
 * The client's quote page: null for an unknown token, or a quote that isn't VALID. Renewing an
 * expired quote brings the same link back; a converted one leads to its order instead.
 */
export async function getPublicQuote(db: D1Database, token: unknown): Promise<PublicQuote | null> {
	const quote = await findQuoteByToken(db, token);
	if (null === quote || 'VALID' !== quote.state) {
		return null;
	}
	const { id, validUntil, eventDate, address1, address2, rentalDays, notes } = quote;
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
		items: quote.items.map((item) => ({
			name: item.name,
			qty: item.qty,
			unit_price: item.unit_price,
			line_total: item.line_total
		})),
		itemsTotal,
		discount,
		transportCost,
		transportedBy,
		quoteTotal,
		notes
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
	return (await findQuoteByToken(db, token))?.id ?? null;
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
