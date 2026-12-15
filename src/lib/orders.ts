import { addDays, getDayOfWeek } from '$lib/datetime';
import { formatBalance } from '$lib/format';
import { franjaOfTime, readTripTimeKind } from '$lib/franja';
import { holdsAnyRole, POLICIES, type Role } from '$lib/roles';
import type { CashConcept } from '$lib/server/services/cash';
import type { MoneyRow, MoneyRowKind } from '$lib/server/services/order-money';
import { findVacationSeason, type VacationSeason } from '$lib/vacation-seasons';
import type { DeliveryMethod, OrderStatus, ReturnMethod } from '$lib/server/services/orders';

export type PricedLine = { product_id: number; qty: number; unit_price: number };

export function isOtherProduct(line: { product_id: number }): boolean {
	return line.product_id < 0;
}

export function rentedLines<Line extends { product_id: number }>(lines: Line[]): Line[] {
	return lines.filter((line) => !isOtherProduct(line));
}

const byProductName = new Intl.Collator('es', { sensitivity: 'base', numeric: true });

export function sortLinesByName<Line extends { name: string }>(lines: readonly Line[]): Line[] {
	return lines.toSorted((first, second) => byProductName.compare(first.name, second.name));
}

function chargedDays(line: PricedLine, rentalDays: number): number {
	return isOtherProduct(line) ? 1 : rentalDays;
}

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
	discount: number;
	orderTotal: number;
};

const ONE_HUNDRED = 100;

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

export function roundedDiscountPercent(pesos: number, itemsTotal: number): number {
	if (0 === itemsTotal) {
		return 0;
	}
	return Math.min(ONE_HUNDRED, Math.round((pesos / itemsTotal) * ONE_HUNDRED));
}

export function discountLabel(discount: { discount: number; discountPercent: number | null }) {
	return null === discount.discountPercent
		? 'Descuento'
		: `Descuento (${discount.discountPercent} %)`;
}

const SUNDAY = 0;
const SATURDAY = 6;

function defaultDeliveryDate(eventDate: string, holidayDates: string[]): string {
	let date = eventDate;
	while (SUNDAY === getDayOfWeek(date) || holidayDates.includes(date)) {
		date = addDays(date, -1);
	}
	return date;
}

function isNonWorkingDay(date: string, holidayDates: string[]): boolean {
	return [SATURDAY, SUNDAY].includes(getDayOfWeek(date)) || holidayDates.includes(date);
}

function defaultPickupDate(
	eventDate: string,
	holidayDates: string[],
	seasons: readonly VacationSeason[]
): string {
	let date = addDays(eventDate, 1);
	let season = findVacationSeason(date, seasons);
	while (null !== season || isNonWorkingDay(date, holidayDates)) {
		date = addDays(null !== season ? season.to : date, 1);
		season = findVacationSeason(date, seasons);
	}
	return date;
}

export type TripDates = { deliveryDate: string; pickupDate: string };

export type FollowingTrips = TripDates & {
	isDeliveryDateTyped: boolean;
	isPickupDateTyped: boolean;
};

export function followEventDate(
	eventDate: string,
	trips: FollowingTrips,
	calendar: { holidayDates: string[]; seasons: readonly VacationSeason[] }
): TripDates {
	const { deliveryDate, pickupDate } = trips;
	const { holidayDates, seasons } = calendar;
	if ('' === eventDate) {
		return { deliveryDate, pickupDate };
	}
	return {
		deliveryDate: trips.isDeliveryDateTyped
			? deliveryDate
			: defaultDeliveryDate(eventDate, holidayDates),
		pickupDate: trips.isPickupDateTyped
			? pickupDate
			: defaultPickupDate(eventDate, holidayDates, seasons)
	};
}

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

const CANCELLABLE: readonly OrderStatus[] = ['CONFIRMED', 'PICKED', 'OUT_FOR_DELIVERY'];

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

export function isLegalTransition(move: OrderMove): boolean {
	if ('CANCELLED' === move.to) {
		return CANCELLABLE.includes(move.from);
	}
	return move.to === forwardStatus(move);
}

export const OPERATIONAL_STATUSES = [
	'PICKED',
	'OUT_FOR_DELIVERY',
	'DELIVERED',
	'OUT_FOR_PICKUP',
	'COMPLETED'
] as const;

export type OperationalStatus = (typeof OPERATIONAL_STATUSES)[number];

export function nextOperationalStatus(move: Omit<OrderMove, 'to'>): OperationalStatus | null {
	return OPERATIONAL_STATUSES.find((to) => isLegalTransition({ ...move, to })) ?? null;
}

export function isPickupStatus(status: OrderStatus): boolean {
	return 'OUT_FOR_PICKUP' === status || 'COMPLETED' === status;
}

const EDITABLE: readonly OrderStatus[] = ['CONFIRMED', 'PICKED', 'OUT_FOR_DELIVERY', 'DELIVERED'];

const LATE_EDITABLE: readonly OrderStatus[] = ['OUT_FOR_PICKUP', 'COMPLETED'];

export function isEditableStatus(status: OrderStatus, roles: readonly Role[]): boolean {
	if (LATE_EDITABLE.includes(status)) {
		return holdsAnyRole(roles, POLICIES.lateOrderEdits);
	}
	return EDITABLE.includes(status);
}

const DELIVERY_LOCKED: readonly OrderStatus[] = [
	'OUT_FOR_DELIVERY',
	'DELIVERED',
	'OUT_FOR_PICKUP',
	'COMPLETED',
	'CANCELLED'
];

const PICKUP_LOCKED: readonly OrderStatus[] = ['COMPLETED', 'CANCELLED'];

export function isTripLocked(
	trip: 'delivery' | 'pickup',
	status: OrderStatus,
	roles: readonly Role[]
): boolean {
	if (holdsAnyRole(roles, POLICIES.tripLockExempt)) {
		return 'CANCELLED' === status;
	}
	return ('delivery' === trip ? DELIVERY_LOCKED : PICKUP_LOCKED).includes(status);
}

export const FRANJA_MESSAGE = 'Escoge la franja: mañana o tarde';
export const DRIVER_TIME_MESSAGE = 'La hora la puso el conductor; solo cambia si cambias la fecha';
export const TIME_REQUIRED_MESSAGE = 'Escribe la hora';

export const EXACT_TIME_MESSAGE = 'La hora exacta solo se cambia en despachos';

export type SettledTime = { time: string; isMarked: boolean } | { message: string };

type TripTimeInput = {
	roles: readonly Role[];
	time: string | null;
	date: string;
	was: { time: string | null; date: string; isMarked: boolean } | null;
};

function settleOfficeTime({ roles, time }: TripTimeInput): SettledTime {
	if (null === time) {
		return { message: TIME_REQUIRED_MESSAGE };
	}
	const isFullClock = holdsAnyRole(roles, POLICIES.tripLockExempt);
	return { time, isMarked: !isFullClock || null === franjaOfTime(time) };
}

function settleSalesTime({ time, date, was }: TripTimeInput): SettledTime {
	if (true === was?.isMarked && was.date === date) {
		return null !== time && time === was.time
			? { time, isMarked: true }
			: { message: DRIVER_TIME_MESSAGE };
	}
	return null === time || null === franjaOfTime(time)
		? { message: FRANJA_MESSAGE }
		: { time, isMarked: false };
}

export function settleDespachosTime(trip: TripTimeInput): SettledTime {
	const marksTimes =
		holdsAnyRole(trip.roles, POLICIES.tripLockExempt) || trip.roles.includes('DRIVER');
	return marksTimes ? settleOfficeTime(trip) : settleSalesTime(trip);
}

type FormTimeInput = {
	time: string | null;
	was: { time: string | null; isMarked: boolean } | null;
};

export function settleOrderFormTime({ time, was }: FormTimeInput): SettledTime {
	if (
		null !== was &&
		null !== was.time &&
		'EXACT' === readTripTimeKind({ time: was.time, driver_set: was.isMarked })
	) {
		return time === was.time ? { time, isMarked: was.isMarked } : { message: EXACT_TIME_MESSAGE };
	}
	return null === time || null === franjaOfTime(time)
		? { message: FRANJA_MESSAGE }
		: { time, isMarked: false };
}

export type CancelledFrom = { cancelledFrom: OrderStatus } | null;

export function isCancelledOnItsWay(cancellation: CancelledFrom): boolean {
	return 'OUT_FOR_DELIVERY' === cancellation?.cancelledFrom;
}

export function hasActiveExtension(extensions: readonly { status: OrderStatus }[]): boolean {
	return extensions.some(({ status }) => 'CANCELLED' !== status);
}

const REPORTABLE: readonly OrderStatus[] = ['DELIVERED', 'OUT_FOR_PICKUP', 'COMPLETED'];

export function isIncidentReportable(order: {
	status: OrderStatus;
	cancellation: CancelledFrom;
}): boolean {
	return REPORTABLE.includes(order.status) || isCancelledOnItsWay(order.cancellation);
}

export const INCIDENT_REFUSAL =
	'Se reporta solo con el pedido entregado, en ruta de recogida o completado.';

export function incidentRefusal(order: {
	status: OrderStatus;
	cancellation: CancelledFrom;
}): string | null {
	return isIncidentReportable(order) ? null : INCIDENT_REFUSAL;
}

export function finishedRefusal(status: OrderStatus): string | null {
	if ('COMPLETED' === status) {
		return 'El pedido ya está completado.';
	}
	return 'CANCELLED' === status ? 'El pedido está cancelado.' : null;
}

export const ORDER_INFLOWS = [
	'INSTALLMENT',
	'SECURITY_DEPOSIT',
	'CANCELLATION_FEE',
	'DAMAGE_CHARGE'
] as const;
const ORDER_OUTFLOWS = ['INSTALLMENT_REFUND', 'DEPOSIT_REFUND', 'CARRIER_PAYMENT'] as const;

export const ORDER_PAYMENT_CONCEPTS = [
	'INSTALLMENT',
	'SECURITY_DEPOSIT',
	'CANCELLATION_FEE',
	...ORDER_OUTFLOWS,
	'DAMAGE_CHARGE'
] as const satisfies readonly ((typeof ORDER_INFLOWS)[number] | (typeof ORDER_OUTFLOWS)[number])[];

export type OrderPaymentConcept = (typeof ORDER_PAYMENT_CONCEPTS)[number];

export function isOrderInflow(concept: OrderPaymentConcept): boolean {
	return (ORDER_INFLOWS as readonly string[]).includes(concept);
}

export function requiresAccount(isInflow: boolean, concept: CashConcept): boolean {
	return !isInflow && 'DEPOSIT_REFUND' !== concept;
}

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

export const FEE_SOURCES = ['NEW', 'INSTALLMENTS', 'DEPOSIT'] as const;

export type FeeSource = (typeof FEE_SOURCES)[number];

export const DAMAGE_CHARGE_SOURCES = ['NEW', 'DEPOSIT'] as const satisfies readonly FeeSource[];

export const RETAINED_FROM_DEPOSIT = 'Retenido del depósito';

type PrintSheet = { firstPageLines: number; linesPerPage: number; closingLines: number };

export type ClosingRows = { left: number; right: number };

const HALF_LETTER_FIRST_COLUMN_ROWS = 15;
const HALF_LETTER_COLUMN_ROWS = 18;

function splitEvenly<Line>(lines: Line[]): [Line[], Line[]] {
	const leftRows = Math.ceil(lines.length / 2);
	return [lines.slice(0, leftRows), lines.slice(leftRows)];
}

export function splitIntoColumnPages<Line>(
	lines: Line[],
	closing: ClosingRows
): [Line[], Line[]][] {
	const pages: [Line[], Line[]][] = [];
	let rest = lines;
	for (;;) {
		const columnRows = 0 === pages.length ? HALF_LETTER_FIRST_COLUMN_ROWS : HALF_LETTER_COLUMN_ROWS;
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

export function formatRemisiones(orderIds: number[]): string {
	const noun = 1 === orderIds.length ? 'Remisión' : 'Remisiones';
	return `${noun} ${orderNumbers.format(orderIds.map(String))}`;
}

export function clientLockedMessage(receivableId: number): string {
	return `Retire el pedido de la cuenta de cobro Nº ${receivableId} antes de cambiar el cliente.`;
}

export function summarizeMoney(rows: MoneyRow[], kinds: readonly MoneyRowKind[]): string[] {
	return rows
		.filter((row) => kinds.includes(row.kind))
		.map((row) => (null === row.amount ? row.label : `${row.label} ${formatBalance(row.amount)}`));
}
