// An order's totals and its lifecycle. The price is per day: each line is qty × unit price ×
// rental days, but an other product's, sold rather than rented, is qty × unit price; and the discount comes off the items only, never off transport. Pure, and every
// input is whole pesos: only the discount's percentage rounds, half-up to the peso. Shared with the
// browser, so the order form recalculates as it's typed and the screens offer only the legal
// transitions.

import { addDays, getDayOfWeek } from '$lib/datetime';
import { formatBalance } from '$lib/format';
import type { CashConcept } from '$lib/server/services/cash';
import type { MoneyRow, MoneyRowKind } from '$lib/server/services/order-money';
import type { DeliveryMethod, OrderStatus, ReturnMethod } from '$lib/server/services/orders';

export type PricedLine = { product_id: number; qty: number; unit_price: number };

/**
 * «Otro producto»: a line for something sold rather than rented, named and priced by hand. Its
 * negative id, numbered within its document, never matches a catalog product.
 */
export function isOtherProduct(line: { product_id: number }): boolean {
	return line.product_id < 0;
}

/** The lines of what's rented: no other product, which holds no stock and comes back from nowhere. */
export function rentedLines<Line extends { product_id: number }>(lines: Line[]): Line[] {
	return lines.filter((line) => !isOtherProduct(line));
}

/** The days a line is charged for: an other product, once. */
function chargedDays(line: PricedLine, rentalDays: number): number {
	return isOtherProduct(line) ? 1 : rentalDays;
}

/**
 * «Descuento»: a whole percentage (0–100) of the items' total, or a legacy record's pesos, saved
 * before percentages and kept as they were until it's saved through the form.
 */
export type DiscountTerm = { percent: number } | { pesos: number };

export type OrderPricing = {
	lines: PricedLine[];
	rentalDays: number;
	discount: DiscountTerm;
	transportCost: number;
};

export type OrderTotals = {
	lineTotals: number[];
	itemsTotal: number;
	/** The discount in pesos. */
	discount: number;
	orderTotal: number;
};

const ONE_HUNDRED = 100;

// In whole numbers: half a peso and up rounds up, with no floating point in between.
function discountPesos(itemsTotal: number, discount: DiscountTerm): number {
	if ('pesos' in discount) {
		return discount.pesos;
	}
	return Math.floor((itemsTotal * discount.percent + ONE_HUNDRED / 2) / ONE_HUNDRED);
}

export function calculateOrderTotals(order: OrderPricing): OrderTotals {
	const lineTotals = order.lines.map(
		(line) => line.qty * line.unit_price * chargedDays(line, order.rentalDays)
	);
	const itemsTotal = lineTotals.reduce((sum, lineTotal) => sum + lineTotal, 0);
	const discount = discountPesos(itemsTotal, order.discount);
	return {
		lineTotals,
		itemsTotal,
		discount,
		orderTotal: itemsTotal - discount + order.transportCost
	};
}

/** A legacy discount's share of the items' total, rounded to the whole percentage its form starts at. */
export function roundedDiscountPercent(pesos: number, itemsTotal: number): number {
	if (0 === itemsTotal) {
		return 0;
	}
	return Math.min(ONE_HUNDRED, Math.round((pesos / itemsTotal) * ONE_HUNDRED));
}

/** The details' «Descuento» row: «Descuento (10 %)», a legacy discount without its percentage. */
export function discountLabel(discount: { discount: number; discountPercent: number | null }) {
	return null === discount.discountPercent
		? 'Descuento'
		: `Descuento (${discount.discountPercent} %)`;
}

const SUNDAY = 0;
const SATURDAY = 6;

// Delivery is the event's day, or the latest earlier day that's neither a Sunday nor a holiday.
function defaultDeliveryDate(eventDate: string, holidayDates: string[]): string {
	let date = eventDate;
	while (SUNDAY === getDayOfWeek(date) || holidayDates.includes(date)) {
		date = addDays(date, -1);
	}
	return date;
}

// Pickup is the first day after the event that's not a Saturday, a Sunday or a holiday.
function defaultPickupDate(eventDate: string, holidayDates: string[]): string {
	let date = addDays(eventDate, 1);
	while ([SATURDAY, SUNDAY].includes(getDayOfWeek(date)) || holidayDates.includes(date)) {
		date = addDays(date, 1);
	}
	return date;
}

export type TripDates = { deliveryDate: string; pickupDate: string };

export type FollowingTrips = TripDates & {
	isDeliveryDateTyped: boolean;
	isPickupDateTyped: boolean;
};

/**
 * A quote's new order: the trips' dates from the event date, each until it's typed by hand. No
 * event date leaves them as they are.
 */
export function followEventDate(
	eventDate: string,
	trips: FollowingTrips,
	holidayDates: string[]
): TripDates {
	const { deliveryDate, pickupDate } = trips;
	if ('' === eventDate) {
		return { deliveryDate, pickupDate };
	}
	return {
		deliveryDate: trips.isDeliveryDateTyped
			? deliveryDate
			: defaultDeliveryDate(eventDate, holidayDates),
		pickupDate: trips.isPickupDateTyped ? pickupDate : defaultPickupDate(eventDate, holidayDates)
	};
}

/** The order form's warnings for trips on the wrong side of the event. They never block. */
export function findEventDateWarnings(dates: {
	eventDate: string;
	deliveryDate: string;
	pickupDate: string;
}): string[] {
	const { eventDate, deliveryDate, pickupDate } = dates;
	if ('' === eventDate) {
		return [];
	}
	const warnings = [];
	if ('' !== deliveryDate && deliveryDate > eventDate) {
		warnings.push('La entrega es después del evento');
	}
	if ('' !== pickupDate && pickupDate < eventDate) {
		warnings.push('La recogida es antes del evento');
	}
	return warnings;
}

export type OrderMove = {
	from: OrderStatus;
	to: OrderStatus;
	deliveryMethod: DeliveryMethod;
	returnMethod: ReturnMethod;
};

// Once the merchandise is with the client, cancelling no longer undoes anything.
const CANCELLABLE: readonly OrderStatus[] = ['CONFIRMED', 'PICKED', 'OUT_FOR_DELIVERY'];

// The route branches on the methods: nobody drives out when the client picks up at the warehouse,
// nor goes to fetch what the client brings back. Nothing leaves CANCELLED: booking it again is a
// new quote, «Cotizar de nuevo».
function forwardStatus(move: OrderMove): OrderStatus | null {
	const isClientPickup = 'CLIENT_PICKUP' === move.deliveryMethod;
	const isClientReturn = 'CLIENT_RETURN' === move.returnMethod;
	const next: Record<OrderStatus, OrderStatus | null> = {
		CONFIRMED: 'PICKED',
		PICKED: isClientPickup ? 'DELIVERED' : 'OUT_FOR_DELIVERY',
		OUT_FOR_DELIVERY: 'DELIVERED',
		DELIVERED: isClientReturn ? 'COMPLETED' : 'OUT_FOR_PICKUP',
		OUT_FOR_PICKUP: 'COMPLETED',
		COMPLETED: null,
		CANCELLED: null
	};
	return next[move.from];
}

/** The only place that decides whether an order may move from one state to another. */
export function isLegalTransition(move: OrderMove): boolean {
	if ('CANCELLED' === move.to) {
		return CANCELLABLE.includes(move.from);
	}
	return move.to === forwardStatus(move);
}

// Cancelling releases the company from the client: it isn't here, so the operational transitions
// can't be used to skip its role lock.
export const OPERATIONAL_STATUSES = [
	'PICKED',
	'OUT_FOR_DELIVERY',
	'DELIVERED',
	'OUT_FOR_PICKUP',
	'COMPLETED'
] as const;

export type OperationalStatus = (typeof OPERATIONAL_STATUSES)[number];

/** The status button's one target, or null: a cancelled or a completed order has none. */
export function nextOperationalStatus(move: Omit<OrderMove, 'to'>): OperationalStatus | null {
	return OPERATIONAL_STATUSES.find((to) => isLegalTransition({ ...move, to })) ?? null;
}

/** Whether a transition belongs to the pickup, and its note with it; otherwise the delivery's. */
export function isPickupStatus(status: OrderStatus): boolean {
	return 'OUT_FOR_PICKUP' === status || 'COMPLETED' === status;
}

// Once the products are on their way back, or the order was cancelled, it's read-only.
const EDITABLE: readonly OrderStatus[] = ['CONFIRMED', 'PICKED', 'OUT_FOR_DELIVERY', 'DELIVERED'];

/** Whether an order in this state can still be edited: from CONFIRMED through DELIVERED. */
export function isEditableStatus(status: OrderStatus): boolean {
	return EDITABLE.includes(status);
}

/** The status a cancelled order was cancelled from, read from its CANCELLED event's `before`. */
export type CancelledFrom = { cancelledFrom: OrderStatus } | null;

/**
 * The only rule for «cancelled on its way»: cancelled from OUT_FOR_DELIVERY, so the merchandise
 * went out and came back. From CONFIRMED or PICKED it never left the warehouse.
 */
export function isCancelledOnItsWay(cancellation: CancelledFrom): boolean {
	return 'OUT_FOR_DELIVERY' === cancellation?.cancelledFrom;
}

// Damage turns up on the return or later, washing: never before the order reaches the client,
// unless it was cancelled on its way and came back.
const REPORTABLE: readonly OrderStatus[] = ['DELIVERED', 'OUT_FOR_PICKUP', 'COMPLETED'];

/** Whether an incident can be reported on an order in this state. */
export function isIncidentReportable(order: {
	status: OrderStatus;
	cancellation: CancelledFrom;
}): boolean {
	return REPORTABLE.includes(order.status) || isCancelledOnItsWay(order.cancellation);
}

// Sales records the money in; only the manager pays it out.
export const ORDER_INFLOWS = [
	'INSTALLMENT',
	'SECURITY_DEPOSIT',
	'CANCELLATION_FEE',
	'DAMAGE_CHARGE'
] as const;
const ORDER_OUTFLOWS = ['INSTALLMENT_REFUND', 'DEPOSIT_REFUND', 'CARRIER_PAYMENT'] as const;

/**
 * The movements an order records from its payment entry, in the order the entry offers them: the
 * damage charge last, apart from the rental's money.
 */
export const ORDER_PAYMENT_CONCEPTS = [
	'INSTALLMENT',
	'SECURITY_DEPOSIT',
	'CANCELLATION_FEE',
	...ORDER_OUTFLOWS,
	'DAMAGE_CHARGE'
] as const satisfies readonly ((typeof ORDER_INFLOWS)[number] | (typeof ORDER_OUTFLOWS)[number])[];

export type OrderPaymentConcept = (typeof ORDER_PAYMENT_CONCEPTS)[number];

/**
 * Whether the money comes in; the rest goes out. The office gives a deposit back; the rest of the
 * money out, and the fee, only the manager records.
 */
export function isOrderInflow(concept: OrderPaymentConcept): boolean {
	return (ORDER_INFLOWS as readonly string[]).includes(concept);
}

/**
 * Whether a transfer must name the account it was paid to: one out does, but a deposit going back,
 * since the client may not have given one. The bank a transfer in came into is always optional.
 */
export function requiresAccount(isInflow: boolean, concept: CashConcept): boolean {
	return !isInflow && 'DEPOSIT_REFUND' !== concept;
}

/**
 * A transfer's account field: «Cuenta de destino» or the bank it came into, marked optional where it
 * may stay blank.
 */
export function bankAccountField(
	isInflow: boolean,
	concept: CashConcept
): { label: string; isRequired: boolean } {
	if (isInflow) {
		return { label: 'Información bancaria (opcional)', isRequired: false };
	}
	const isRequired = requiresAccount(isInflow, concept);
	return { label: isRequired ? 'Cuenta de destino' : 'Cuenta de destino (opcional)', isRequired };
}

/** Where a «Cargo por cancelación» comes from: new money, or money the order already holds. */
export const FEE_SOURCES = ['NEW', 'INSTALLMENTS', 'DEPOSIT'] as const;

export type FeeSource = (typeof FEE_SOURCES)[number];

/** Where a «Cobro por novedad» comes from: never the payments, which pay the order's Total. */
export const DAMAGE_CHARGE_SOURCES = ['NEW', 'DEPOSIT'] as const satisfies readonly FeeSource[];

/**
 * A damage charge kept from the deposit moves no money, so the client picks no method: its pair is
 * recorded as «Otro» with this, which keeps it off every Efectivo por entregar.
 */
export const RETAINED_FROM_DEPOSIT = 'Retenido del depósito';

type PrintSheet = { firstPageLines: number; linesPerPage: number; closingLines: number };

/** The rows the closing takes at the foot of each column of the last half-letter sheet. */
export type ClosingRows = { left: number; right: number };

// A landscape half-letter sheet holds its lines in two columns of 15 rows under the client's band,
// 18 on the next sheets, one row per line.
const HALF_LETTER_FIRST_COLUMN_ROWS = 15;
const HALF_LETTER_COLUMN_ROWS = 18;

function splitEvenly<Line>(lines: Line[]): [Line[], Line[]] {
	const leftRows = Math.ceil(lines.length / 2);
	return [lines.slice(0, leftRows), lines.slice(leftRows)];
}

/**
 * The printout's lines, sheet by sheet, each sheet already in its two columns. The closing sits at
 * the foot of each column, so a column under a short closing (the signature) runs longer than one
 * under a tall one (the totals): the columns stay even unless that costs the closing a sheet.
 */
export function splitIntoColumnPages<Line>(
	lines: Line[],
	closing: ClosingRows
): [Line[], Line[]][] {
	const pages: [Line[], Line[]][] = [];
	let rest = lines;
	for (;;) {
		const columnRows = 0 === pages.length ? HALF_LETTER_FIRST_COLUMN_ROWS : HALF_LETTER_COLUMN_ROWS;
		// A closing taller than its column leaves the column no lines, never fewer than none.
		const leftRoom = Math.max(0, columnRows - closing.left);
		const rightRoom = Math.max(0, columnRows - closing.right);
		if (rest.length <= leftRoom + rightRoom) {
			const evenRows = Math.ceil(rest.length / 2);
			const leftRows = Math.min(leftRoom, Math.max(evenRows, rest.length - rightRoom));
			pages.push([rest.slice(0, leftRows), rest.slice(leftRows)]);
			return pages;
		}
		const onThisPage = rest.slice(0, 2 * columnRows);
		pages.push(splitEvenly(onThisPage));
		rest = rest.slice(onThisPage.length);
	}
}

/**
 * A letter printout's lines, sheet by sheet: the last one keeps room for the totals and signature.
 * `linesOf` says how many lines of room one takes, for a line that carries more than itself.
 */
function splitIntoPages<Line>(
	lines: Line[],
	sheet: PrintSheet,
	linesOf: (line: Line) => number
): Line[][] {
	const pages: Line[][] = [[]];
	let usedLines = 0;
	const roomOnPage = () => (1 === pages.length ? sheet.firstPageLines : sheet.linesPerPage);
	for (const line of lines) {
		if (usedLines + linesOf(line) > roomOnPage()) {
			pages.push([]);
			usedLines = 0;
		}
		pages[pages.length - 1].push(line);
		usedLines += linesOf(line);
	}
	if (usedLines > roomOnPage() - sheet.closingLines) {
		pages.push([]);
	}
	return pages;
}

// A letter sheet in lines of 16px, the row height of the cuenta de cobro's table: 952px between its
// margins. The first page gives 17 lines to the opening; the others, 7 to the header and 4 to the
// head of an order that continues on them. «1 de N» sits in the margin, taking no line.
// ponytail: a product name that wraps counts as one line; measure rows if a sheet ever overflows.
const LETTER_SHEET: PrintSheet = { firstPageLines: 42, linesPerPage: 48, closingLines: 17 };
const BLOCK_HEAD_LINES = 4;
const BLOCK_TOTALS_LINES = 5;

type PrintedOrder = { id: number; items: unknown[] };

type PrintedLine<Order extends PrintedOrder> = {
	order: Order;
	item: Order['items'][number];
	isFirst: boolean;
	isLast: boolean;
};

/** An order's lines on one sheet. `isClosed` when its totals go under them, on this sheet. */
export type OrderBlock<Order extends PrintedOrder> = {
	order: Order;
	items: Order['items'];
	isClosed: boolean;
};

function toPrintedLines<Order extends PrintedOrder>(order: Order): PrintedLine<Order>[] {
	return order.items.map((item, index) => ({
		order,
		item,
		isFirst: 0 === index,
		isLast: order.items.length - 1 === index
	}));
}

function toBlocks<Order extends PrintedOrder>(lines: PrintedLine<Order>[]): OrderBlock<Order>[] {
	const blocks: OrderBlock<Order>[] = [];
	for (const { order, item, isLast } of lines) {
		const block = blocks.at(-1);
		if (order.id === block?.order.id) {
			block.items.push(item);
			block.isClosed = isLast;
		} else {
			blocks.push({ order, items: [item], isClosed: isLast });
		}
	}
	return blocks;
}

/**
 * A cuenta de cobro's orders, sheet by sheet on letter paper. `paidLines` are the rows that follow
 * the last total, «ABONOS» and «SALDO A PAGAR»: in the closing, and under a single order's totals
 * when they stay with its last line.
 */
export function splitOrdersIntoPages<Order extends PrintedOrder>(
	orders: Order[],
	paidLines = 0
): OrderBlock<Order>[][] {
	const lines = orders.flatMap((order) => toPrintedLines(order));
	const totalsLines = BLOCK_TOTALS_LINES + (1 === orders.length ? paidLines : 0);
	const linesOf = (line: PrintedLine<Order>) =>
		1 + (line.isFirst ? BLOCK_HEAD_LINES : 0) + (line.isLast ? totalsLines : 0);
	const sheet = { ...LETTER_SHEET, closingLines: LETTER_SHEET.closingLines + paidLines };
	return splitIntoPages(lines, sheet, linesOf).map(toBlocks);
}

const orderNumbers = new Intl.ListFormat('es');

/** The printout's «Concepto»: `Remisión 1043`, `Remisiones 1060, 1061 y 1072`. */
export function formatRemisiones(orderIds: number[]): string {
	const noun = 1 === orderIds.length ? 'Remisión' : 'Remisiones';
	return `${noun} ${orderNumbers.format(orderIds.map(String))}`;
}

/** Why a billed order's client can't change: its cuenta de cobro bills other orders too. */
export function clientLockedMessage(receivableId: number): string {
	return `Retire el pedido de la cuenta de cobro Nº ${receivableId} antes de cambiar el cliente.`;
}

/** The money statement's rows of `kinds`, each as «label $amount» (a cuenta's, the label alone). */
export function summarizeMoney(rows: MoneyRow[], kinds: readonly MoneyRowKind[]): string[] {
	return rows
		.filter((row) => kinds.includes(row.kind))
		.map((row) => (null === row.amount ? row.label : `${row.label} ${formatBalance(row.amount)}`));
}
