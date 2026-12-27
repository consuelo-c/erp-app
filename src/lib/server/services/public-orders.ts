import { addDays, getInstantDate, getTodaysDate } from '#lib/datetime.ts';
import type { QuoteState, TransportedBy } from '#lib/quotes.ts';
import { publicTokenSchema } from '../public-token';
import {
	buildMoneyStatement,
	readMoneyFigures,
	type MoneyRow,
	type MoneyStatement
} from './order-money';
import {
	getOrderByToken,
	type DeliveryMethod,
	type Order,
	type OrderStatus,
	type ReturnMethod
} from './orders';
import { toPublicLine, type PublicLine } from './priced-documents';
import { getQuoteByToken } from './quotes';
import { readBreB, readSettings, type BreB } from './settings';

export const CLIENT_WINDOW_DAYS = 30;

export function getClientWindowStart(): string {
	return addDays(getTodaysDate(), -CLIENT_WINDOW_DAYS);
}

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
	observations: string | null;
	depositHeld: number;
	receivableId: number | null;
	money: MoneyStatement;
	breB: BreB;
};

const GUARANTEE_LABELS: Partial<Record<MoneyRow['kind'], string>> = {
	depositAgreed: 'Depósito de garantía acordado',
	depositReceived: 'Depósito de garantía recibido'
};

function withGuaranteeLabels(money: MoneyStatement): MoneyStatement {
	return {
		...money,
		rows: money.rows.map((row) => ({ ...row, label: GUARANTEE_LABELS[row.kind] ?? row.label }))
	};
}

function toPublicOrder(
	order: Order,
	{ depositHeld, money, breB }: Pick<PublicOrder, 'breB' | 'depositHeld' | 'money'>
): PublicOrder {
	const { delivery } = order;
	return {
		id: order.id,
		status: order.status,
		clientName: order.client.name,
		eventDate: order.eventDate,
		rentalDays: order.rentalDays,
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
		money,
		breB
	};
}

export async function getPublicOrder(db: D1Database, token: unknown): Promise<PublicOrder | null> {
	const order = await getOrderByToken(db, token);
	if (null === order || order.eventDate < getClientWindowStart()) {
		return null;
	}
	const [figures, breB] = await Promise.all([readMoneyFigures(db, order.id), readBreB(db)]);
	if (null === figures) {
		return null;
	}
	const { depositHeld } = figures;
	const money = withGuaranteeLabels(buildMoneyStatement(figures));
	return toPublicOrder(order, { depositHeld, money, breB });
}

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

export type PublicQuote = {
	id: number;
	state: Extract<QuoteState, 'VALID' | 'CANCELLED'>;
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
	transportCost: number | null;
	transportedBy: TransportedBy;
	quoteTotal: number;
	observations: string | null;
	breB: BreB;
};

export type ExpiredQuote = { missing: 'expired'; id: number; validUntil: string };

type ReadQuote = NonNullable<Awaited<ReturnType<typeof getQuoteByToken>>>;

function toPublicQuote(quote: ReadQuote, state: PublicQuote['state'], breB: BreB): PublicQuote {
	const { id, validUntil, eventDate, address1, address2, rentalDays, observations } = quote;
	const { itemsTotal, discount, transportCost, transportedBy, quoteTotal } = quote;
	return {
		id,
		state,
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
		observations,
		breB
	};
}

export async function getPublicQuote(
	db: D1Database,
	token: unknown
): Promise<PublicQuote | ExpiredQuote | null> {
	const quote = await getQuoteByToken(db, token);
	if (null === quote) {
		return null;
	}
	if ('EXPIRED' === quote.state) {
		return { missing: 'expired', id: quote.id, validUntil: quote.validUntil };
	}
	if (!('VALID' === quote.state || 'CANCELLED' === quote.state)) {
		return null;
	}
	return toPublicQuote(quote, quote.state, await readBreB(db));
}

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

export async function findQuoteIdByToken(db: D1Database, token: unknown): Promise<number | null> {
	return (await getQuoteByToken(db, token))?.id ?? null;
}

export async function getClientTerms(db: D1Database): Promise<string> {
	const { TERMS_CONDITIONS: text } = await readSettings(db, ['TERMS_CONDITIONS']);
	return text;
}

export async function getWhatsAppHref(db: D1Database, text: string): Promise<string> {
	const { COMPANY_WHATSAPP: number } = await readSettings(db, ['COMPANY_WHATSAPP']);
	return `https://wa.me/${number}?text=${encodeURIComponent(text)}`;
}
