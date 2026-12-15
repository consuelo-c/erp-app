import { expect, test } from 'vitest';
import type { Role } from '$lib/roles';
import { ORDER_STATUSES, type OrderStatus } from '$lib/server/services/orders';
import {
	calculateOrderTotals,
	findEventDateWarnings,
	followEventDate,
	isCancelledOnItsWay,
	isOtherProduct,
	rentedLines,
	isIncidentReportable,
	isLegalTransition,
	isEditableStatus,
	isTripLocked,
	settleDespachosTime,
	nextOperationalStatus,
	formatRemisiones,
	splitIntoColumnPages,
	splitOrdersIntoPages,
	roundedDiscountPercent,
	discountLabel,
	sortLinesByName
} from './orders';

const order1043 = {
	lines: [
		{ product_id: 1, qty: 120, unit_price: 2500 },
		{ product_id: 2, qty: 12, unit_price: 12000 },
		{ product_id: 3, qty: 120, unit_price: 900 }
	],
	rentalDays: 2,
	discount: { percent: 10 },
	transportCost: 180000
};

test("order #1043's lines, subtotal, discount and total: the discount comes off the items only", () => {
	expect(calculateOrderTotals(order1043)).toEqual({
		lineTotals: [600000, 288000, 216000],
		itemsTotal: 1104000,
		discount: 110400,
		orderTotal: 1173600
	});
});

test('the discount is rounded half-up to the peso', () => {
	const lines = [{ product_id: 1, qty: 1, unit_price: 123455 }];
	const totals = (percent: number) =>
		calculateOrderTotals({ lines, rentalDays: 1, discount: { percent }, transportCost: 0 });
	expect(totals(10).discount).toBe(12346);
	expect(totals(1).discount).toBe(1235);
	expect(totals(3).discount).toBe(3704);
});

test('0 % leaves the items whole; 100 % leaves only the transport', () => {
	expect(calculateOrderTotals({ ...order1043, discount: { percent: 0 } })).toMatchObject({
		discount: 0,
		orderTotal: 1284000
	});
	expect(calculateOrderTotals({ ...order1043, discount: { percent: 100 } })).toMatchObject({
		discount: 1104000,
		orderTotal: 180000
	});
});

test('a legacy discount in pesos is kept as is, even over the subtotal', () => {
	expect(calculateOrderTotals({ ...order1043, discount: { pesos: 104000 } })).toMatchObject({
		discount: 104000,
		orderTotal: 1180000
	});
	const cheaper = { ...order1043, rentalDays: 0, discount: { pesos: 104000 } };
	expect(calculateOrderTotals(cheaper)).toMatchObject({ discount: 104000, orderTotal: 76000 });
});

test("a legacy discount's rounded share of the subtotal, for its form", () => {
	expect(roundedDiscountPercent(50000, 430000)).toBe(12);
	expect(roundedDiscountPercent(104000, 1104000)).toBe(9);
	expect(roundedDiscountPercent(50000, 0)).toBe(0);
	expect(roundedDiscountPercent(500000, 430000)).toBe(100);
});

test("the details' «Descuento» row names its percentage; a legacy one, or none, has none", () => {
	expect(discountLabel({ discount: 12346, discountPercent: 10 })).toBe('Descuento (10 %)');
	expect(discountLabel({ discount: 50000, discountPercent: null })).toBe('Descuento');
	expect(discountLabel({ discount: 0, discountPercent: null })).toBe('Descuento');
});

const company = { deliveryMethod: 'COMPANY_DELIVERY', returnMethod: 'COMPANY_PICKUP' } as const;
const external = { deliveryMethod: 'EXTERNAL_CARRIER', returnMethod: 'EXTERNAL_CARRIER' } as const;
const client = { deliveryMethod: 'CLIENT_PICKUP', returnMethod: 'CLIENT_RETURN' } as const;

type Methods = typeof company | typeof external | typeof client;

function isLegal(from: OrderStatus, to: OrderStatus, methods: Methods = company): boolean {
	return isLegalTransition({ from, to, ...methods });
}

test('the straight route: pick, and from out for pickup to completed', () => {
	for (const methods of [company, external, client]) {
		expect(isLegal('CONFIRMED', 'PICKED', methods)).toBe(true);
		expect(isLegal('OUT_FOR_DELIVERY', 'DELIVERED', methods)).toBe(true);
		expect(isLegal('OUT_FOR_PICKUP', 'COMPLETED', methods)).toBe(true);
	}
});

test('out for delivery is skipped only when the client picks up', () => {
	expect(isLegal('PICKED', 'OUT_FOR_DELIVERY', company)).toBe(true);
	expect(isLegal('PICKED', 'OUT_FOR_DELIVERY', external)).toBe(true);
	expect(isLegal('PICKED', 'OUT_FOR_DELIVERY', client)).toBe(false);
	expect(isLegal('PICKED', 'DELIVERED', client)).toBe(true);
	expect(isLegal('PICKED', 'DELIVERED', company)).toBe(false);
	expect(isLegal('PICKED', 'DELIVERED', external)).toBe(false);
});

test('out for pickup is skipped only when the client brings it back', () => {
	expect(isLegal('DELIVERED', 'OUT_FOR_PICKUP', company)).toBe(true);
	expect(isLegal('DELIVERED', 'OUT_FOR_PICKUP', external)).toBe(true);
	expect(isLegal('DELIVERED', 'OUT_FOR_PICKUP', client)).toBe(false);
	expect(isLegal('DELIVERED', 'COMPLETED', client)).toBe(true);
	expect(isLegal('DELIVERED', 'COMPLETED', company)).toBe(false);
	expect(isLegal('DELIVERED', 'COMPLETED', external)).toBe(false);
});

test('the two axes are independent: client pickup with a company return', () => {
	const mixed = { deliveryMethod: 'CLIENT_PICKUP', returnMethod: 'COMPANY_PICKUP' } as const;
	expect(isLegalTransition({ from: 'PICKED', to: 'DELIVERED', ...mixed })).toBe(true);
	expect(isLegalTransition({ from: 'DELIVERED', to: 'OUT_FOR_PICKUP', ...mixed })).toBe(true);
});

test('cancelling is legal until the merchandise reaches the client', () => {
	for (const from of ['CONFIRMED', 'PICKED', 'OUT_FOR_DELIVERY'] as const) {
		expect(isLegal(from, 'CANCELLED')).toBe(true);
	}
	for (const from of ['DELIVERED', 'OUT_FOR_PICKUP', 'COMPLETED', 'CANCELLED'] as const) {
		expect(isLegal(from, 'CANCELLED')).toBe(false);
	}
});

test('nothing leaves CANCELLED', () => {
	for (const to of ORDER_STATUSES) {
		expect(isLegal('CANCELLED', to)).toBe(false);
	}
});

test('skipping a state, going back and leaving COMPLETED are illegal', () => {
	expect(isLegal('CONFIRMED', 'DELIVERED')).toBe(false);
	expect(isLegal('PICKED', 'CONFIRMED')).toBe(false);
	for (const to of ['DELIVERED', 'OUT_FOR_PICKUP', 'CONFIRMED'] as const) {
		expect(isLegal('COMPLETED', to)).toBe(false);
		expect(isLegal('CANCELLED', to)).toBe(false);
	}
});

test("the status button's one target follows the methods; cancelled and completed have none", () => {
	const next = (from: OrderStatus, methods: Methods = company) =>
		nextOperationalStatus({ from, ...methods });
	expect(next('CONFIRMED')).toBe('PICKED');
	expect(next('PICKED')).toBe('OUT_FOR_DELIVERY');
	expect(next('PICKED', client)).toBe('DELIVERED');
	expect(next('DELIVERED')).toBe('OUT_FOR_PICKUP');
	expect(next('DELIVERED', client)).toBe('COMPLETED');
	for (const from of ['CANCELLED', 'COMPLETED'] as const) {
		expect(next(from)).toBeNull();
	}
});

test('cancelled on its way: only from OUT_FOR_DELIVERY, read from the cancellation', () => {
	expect(isCancelledOnItsWay({ cancelledFrom: 'OUT_FOR_DELIVERY' })).toBe(true);
	expect(isCancelledOnItsWay({ cancelledFrom: 'CONFIRMED' })).toBe(false);
	expect(isCancelledOnItsWay({ cancelledFrom: 'PICKED' })).toBe(false);
	expect(isCancelledOnItsWay(null)).toBe(false);
	const cancelled = (cancelledFrom: OrderStatus) => ({
		status: 'CANCELLED' as const,
		cancellation: { cancelledFrom }
	});
	expect(isIncidentReportable(cancelled('OUT_FOR_DELIVERY'))).toBe(true);
	expect(isIncidentReportable(cancelled('PICKED'))).toBe(false);
	expect(isIncidentReportable({ status: 'DELIVERED', cancellation: null })).toBe(true);
	expect(isIncidentReportable({ status: 'OUT_FOR_DELIVERY', cancellation: null })).toBe(false);
});

function linesOf(count: number): number[] {
	return Array.from({ length: count }, (_, index) => index);
}

const QUOTE_CLOSING = { left: 7, right: 7 };
const ORDER_CLOSING = { left: 2, right: 9 };

function columnLengths<Line>(pages: [Line[], Line[]][]): number[][] {
	return pages.map((columns) => columns.map((column) => column.length));
}

test('up to 16 lines print on one sheet with a 7-and-7 closing under them', () => {
	expect(columnLengths(splitIntoColumnPages(linesOf(16), QUOTE_CLOSING))).toEqual([[8, 8]]);
	expect(columnLengths(splitIntoColumnPages(linesOf(17), QUOTE_CLOSING))).toEqual([
		[9, 8],
		[0, 0]
	]);
});

test('order #4107, 13 products and 2 services, prints on one sheet split 8 and 7', () => {
	expect(splitIntoColumnPages(linesOf(15), QUOTE_CLOSING)).toEqual([
		[linesOf(8), [8, 9, 10, 11, 12, 13, 14]]
	]);
});

test('45 lines take two sheets: 15 and 15 on the first, 8 and 7 with the closing on the second', () => {
	const pages = splitIntoColumnPages(linesOf(45), QUOTE_CLOSING);
	expect(columnLengths(pages)).toEqual([
		[15, 15],
		[8, 7]
	]);
	expect(pages.flat(2)).toEqual(linesOf(45));
});

test('lines filling the first sheet exactly leave the closing a second one', () => {
	expect(columnLengths(splitIntoColumnPages(linesOf(30), QUOTE_CLOSING))).toEqual([
		[15, 15],
		[0, 0]
	]);
});

test('columns stay even, the left one taking the odd line, while the closing fits under them', () => {
	expect(splitIntoColumnPages(linesOf(5), ORDER_CLOSING)).toEqual([[linesOf(3), [3, 4]]]);
	expect(splitIntoColumnPages(linesOf(1), ORDER_CLOSING)).toEqual([[[0], []]]);
	expect(splitIntoColumnPages(linesOf(0), ORDER_CLOSING)).toEqual([[[], []]]);
	expect(columnLengths(splitIntoColumnPages(linesOf(12), ORDER_CLOSING))).toEqual([[6, 6]]);
});

test('19 lines fit an order on one sheet, the left column running on to the signature; #1075’s 20 take two', () => {
	const pages = splitIntoColumnPages(linesOf(19), ORDER_CLOSING);
	expect(pages).toEqual([[linesOf(13), [13, 14, 15, 16, 17, 18]]]);
	expect(columnLengths(splitIntoColumnPages(linesOf(17), ORDER_CLOSING))).toEqual([[11, 6]]);
	expect(columnLengths(splitIntoColumnPages(linesOf(20), ORDER_CLOSING))).toEqual([
		[10, 10],
		[0, 0]
	]);
});

test('22 lines leave an order its closing on a second sheet, both columns even on the first', () => {
	expect(columnLengths(splitIntoColumnPages(linesOf(22), ORDER_CLOSING))).toEqual([
		[11, 11],
		[0, 0]
	]);
});

test('a later sheet holds 18 rows a column, 16 and 9 on the last one under an order closing', () => {
	const pages = splitIntoColumnPages(linesOf(55), ORDER_CLOSING);
	expect(columnLengths(pages)).toEqual([
		[15, 15],
		[16, 9]
	]);
	expect(pages.flat(2)).toEqual(linesOf(55));
});

test('a closing taller than its column leaves that column empty, the lines going to the other', () => {
	expect(columnLengths(splitIntoColumnPages(linesOf(6), { left: 40, right: 6 }))).toEqual([[0, 6]]);
	expect(columnLengths(splitIntoColumnPages(linesOf(12), { left: 40, right: 6 }))).toEqual([
		[6, 6],
		[0, 0]
	]);
});

function orderOf(id: number, lineCount: number) {
	return { id, items: linesOf(lineCount) };
}

test('three orders of 15 lines take two letter sheets, every line printed once', () => {
	const orders = [orderOf(1, 15), orderOf(2, 15), orderOf(3, 15)];
	const pages = splitOrdersIntoPages(orders);
	expect(pages).toHaveLength(2);
	expect(pages.flat().flatMap((block) => block.items)).toHaveLength(45);
});

test('an order split across sheets closes where its last line is, with its totals', () => {
	const pages = splitOrdersIntoPages([orderOf(1, 15), orderOf(2, 15), orderOf(3, 15)]);
	const blocksOfSecond = pages.flat().filter((block) => 2 === block.order.id);
	expect(blocksOfSecond.map((block) => block.isClosed)).toEqual([false, true]);
	expect(blocksOfSecond[1].items.at(-1)).toBe(14);
});

test('lines that leave no room for the closing give it a sheet of its own, their totals behind', () => {
	const pages = splitOrdersIntoPages([orderOf(1, 30)]);
	expect(pages).toHaveLength(2);
	expect(pages[0][0].isClosed).toBe(true);
	expect(pages[1]).toEqual([]);
});

test('«ABONOS» and «SALDO A PAGAR» take room: a closing that fitted moves to a sheet of its own', () => {
	expect(splitOrdersIntoPages([orderOf(1, 13)])).toHaveLength(1);
	const pages = splitOrdersIntoPages([orderOf(1, 13)], 2);
	expect(pages).toHaveLength(2);
	expect(pages[0][0].isClosed).toBe(true);
	expect(pages[1]).toEqual([]);
});

test("the concept lists every order's number", () => {
	expect(formatRemisiones([1043])).toBe('Remisión 1043');
	expect(formatRemisiones([1043, 1060])).toBe('Remisiones 1043 y 1060');
	expect(formatRemisiones([1060, 1061, 1072])).toBe('Remisiones 1060, 1061 y 1072');
});

const HOLIDAYS = ['2026-12-08'];
const UNTYPED = {
	deliveryDate: '',
	pickupDate: '',
	isDeliveryDateTyped: false,
	isPickupDateTyped: false
};

test.each([
	{ day: 'Saturday 5', event: '2026-12-05', deliveryDate: '2026-12-05', pickupDate: '2026-12-07' },
	{ day: 'Friday 4', event: '2026-12-04', deliveryDate: '2026-12-04', pickupDate: '2026-12-07' },
	{ day: 'Sunday 6', event: '2026-12-06', deliveryDate: '2026-12-05', pickupDate: '2026-12-07' },
	{ day: 'Monday 7', event: '2026-12-07', deliveryDate: '2026-12-07', pickupDate: '2026-12-09' },
	{
		day: 'holiday Tuesday 8',
		event: '2026-12-08',
		deliveryDate: '2026-12-07',
		pickupDate: '2026-12-09'
	}
])('an event on $day December gets its default delivery and pickup', ({ event, ...expected }) => {
	const { deliveryDate, pickupDate } = expected;
	expect(followEventDate(event, UNTYPED, { holidayDates: HOLIDAYS, seasons: [] })).toEqual({
		deliveryDate,
		pickupDate
	});
});

test('moving the event moves both dates; one typed by hand stays while the other follows', () => {
	const first = followEventDate('2026-12-05', UNTYPED, { holidayDates: HOLIDAYS, seasons: [] });
	expect(
		followEventDate('2026-12-04', { ...UNTYPED, ...first }, { holidayDates: HOLIDAYS, seasons: [] })
	).toEqual({
		deliveryDate: '2026-12-04',
		pickupDate: '2026-12-07'
	});
	const typed = {
		...first,
		pickupDate: '2026-12-10',
		isDeliveryDateTyped: false,
		isPickupDateTyped: true
	};
	expect(followEventDate('2026-12-07', typed, { holidayDates: HOLIDAYS, seasons: [] })).toEqual({
		deliveryDate: '2026-12-07',
		pickupDate: '2026-12-10'
	});
});

test('no event date leaves both dates empty, and typing one fills them', () => {
	expect(followEventDate('', UNTYPED, { holidayDates: HOLIDAYS, seasons: [] })).toEqual({
		deliveryDate: '',
		pickupDate: ''
	});
	expect(followEventDate('2026-12-06', UNTYPED, { holidayDates: HOLIDAYS, seasons: [] })).toEqual({
		deliveryDate: '2026-12-05',
		pickupDate: '2026-12-07'
	});
});

test('a saved order counts its dates as typed: moving its event leaves them as saved', () => {
	const saved = {
		deliveryDate: '2026-08-14',
		pickupDate: '2026-08-17',
		isDeliveryDateTyped: true,
		isPickupDateTyped: true
	};
	expect(followEventDate('2026-08-22', saved, { holidayDates: HOLIDAYS, seasons: [] })).toEqual({
		deliveryDate: '2026-08-14',
		pickupDate: '2026-08-17'
	});
});

test('a delivery after the event and a pickup before it each warn', () => {
	const event = { eventDate: '2026-08-22', deliveryDate: '2026-08-22', pickupDate: '2026-08-24' };
	expect(findEventDateWarnings(event)).toEqual([]);
	expect(findEventDateWarnings({ ...event, deliveryDate: '2026-08-23' })).toEqual([
		'La entrega es después del evento'
	]);
	expect(findEventDateWarnings({ ...event, pickupDate: '2026-08-17' })).toEqual([
		'La recogida es antes del evento'
	]);
	expect(
		findEventDateWarnings({ ...event, deliveryDate: '2026-08-23', pickupDate: '2026-08-21' })
	).toEqual(['La entrega es después del evento', 'La recogida es antes del evento']);
});

test('blank dates never warn', () => {
	expect(
		findEventDateWarnings({ eventDate: '', deliveryDate: '2026-08-23', pickupDate: '' })
	).toEqual([]);
	expect(
		findEventDateWarnings({ eventDate: '2026-08-22', deliveryDate: '', pickupDate: '' })
	).toEqual([]);
});

test('an other-product line is charged once, never per rental day, and takes the discount', () => {
	const totals = calculateOrderTotals({
		lines: [
			{ product_id: 1, qty: 10, unit_price: 2500 },
			{ product_id: -1, qty: 10, unit_price: 50000 }
		],
		rentalDays: 3,
		discount: { percent: 10 },
		transportCost: 0
	});
	expect(totals).toEqual({
		lineTotals: [75000, 500000],
		itemsTotal: 575000,
		discount: 57500,
		orderTotal: 517500
	});
});

test('an other product is a line with a negative product id', () => {
	expect(isOtherProduct({ product_id: -1 })).toBe(true);
	expect(isOtherProduct({ product_id: 7 })).toBe(false);
});

test('the rented lines leave other products out', () => {
	const lines = [{ product_id: 3 }, { product_id: -1 }, { product_id: 5 }];
	expect(rentedLines(lines)).toEqual([{ product_id: 3 }, { product_id: 5 }]);
});

const EDITABLE_BY: [Role, OrderStatus[]][] = [
	['SALES', ['CONFIRMED', 'PICKED', 'OUT_FOR_DELIVERY', 'DELIVERED']],
	[
		'MANAGER',
		['CONFIRMED', 'PICKED', 'OUT_FOR_DELIVERY', 'DELIVERED', 'OUT_FOR_PICKUP', 'COMPLETED']
	],
	['ADMIN', ['CONFIRMED', 'PICKED', 'OUT_FOR_DELIVERY', 'DELIVERED', 'OUT_FOR_PICKUP', 'COMPLETED']]
];

test.each(EDITABLE_BY)('%s may edit an order only in its editable statuses', (role, editable) => {
	const editableStatuses = ORDER_STATUSES.filter((status) => isEditableStatus(status, [role]));
	expect(editableStatuses).toEqual(editable);
});

test('a Ventas rep who is also Gerente edits late; nobody edits a cancelled order', () => {
	expect(isEditableStatus('COMPLETED', ['SALES', 'MANAGER'])).toBe(true);
	expect(isEditableStatus('CANCELLED', ['ADMIN', 'MANAGER', 'SALES'])).toBe(false);
});

test('sortLinesByName orders lines by product name in Spanish, ignoring accents and case', () => {
	const lines = [
		{ product_id: 1, name: 'Sillas Adultos' },
		{ product_id: 2, name: 'ánfora' },
		{ product_id: 3, name: 'Mantel Ñandú' },
		{ product_id: 4, name: 'mantel negro' },
		{ product_id: 5, name: 'Árbol' },
		{ product_id: 6, name: 'Copa' }
	];

	expect(sortLinesByName(lines).map((line) => line.name)).toEqual([
		'ánfora',
		'Árbol',
		'Copa',
		'mantel negro',
		'Mantel Ñandú',
		'Sillas Adultos'
	]);
	expect(lines[0].name).toBe('Sillas Adultos');
});

const LOCKED_DELIVERY_FOR_SALES = ['OUT_FOR_DELIVERY', 'DELIVERED', 'OUT_FOR_PICKUP', 'COMPLETED'];

test.each(['SALES', 'DRIVER'] as const)(
	'%s: the delivery locks from En ruta de entrega, the pickup at Completado',
	(role) => {
		const locked = (trip: 'delivery' | 'pickup') =>
			ORDER_STATUSES.filter((status) => isTripLocked(trip, status, [role]));
		expect(locked('delivery')).toEqual([...LOCKED_DELIVERY_FOR_SALES, 'CANCELLED']);
		expect(locked('pickup')).toEqual(['COMPLETED', 'CANCELLED']);
	}
);

test.each(['ADMIN', 'MANAGER'] as const)('%s: either trip locks only when cancelled', (role) => {
	for (const trip of ['delivery', 'pickup'] as const) {
		expect(ORDER_STATUSES.filter((status) => isTripLocked(trip, status, [role]))).toEqual([
			'CANCELLED'
		]);
	}
});

const FRESH = { date: '2026-08-14', was: null };
const MARKED = { date: '2026-08-14', was: { time: '10:30', date: '2026-08-14', isMarked: true } };

test('a Driver always marks the time; a time is always required', () => {
	expect(settleDespachosTime({ roles: ['DRIVER'], time: '09:10', ...FRESH })).toEqual({
		time: '09:10',
		isMarked: true
	});
	expect(settleDespachosTime({ roles: ['DRIVER'], time: '08:00', ...FRESH })).toEqual({
		time: '08:00',
		isMarked: true
	});
	expect(settleDespachosTime({ roles: ['DRIVER'], time: null, ...FRESH })).toEqual({
		message: 'Escribe la hora'
	});
});

test.each(['ADMIN', 'MANAGER'] as const)('%s marks an exact time; a franja clears it', (role) => {
	expect(settleDespachosTime({ roles: [role], time: '11:15', ...MARKED })).toEqual({
		time: '11:15',
		isMarked: true
	});
	expect(settleDespachosTime({ roles: [role], time: '14:00', ...MARKED })).toEqual({
		time: '14:00',
		isMarked: false
	});
	expect(settleDespachosTime({ roles: [role], time: null, ...FRESH })).toEqual({
		message: 'Escribe la hora'
	});
});

test('Sales picks a franja, never marks, and keeps a marked time only on the same date', () => {
	const franja = 'Escoge la franja: mañana o tarde';
	expect(settleDespachosTime({ roles: ['SALES'], time: '08:00', ...FRESH })).toEqual({
		time: '08:00',
		isMarked: false
	});
	expect(settleDespachosTime({ roles: ['SALES'], time: '09:00', ...FRESH })).toEqual({
		message: franja
	});
	expect(settleDespachosTime({ roles: ['SALES'], time: null, ...FRESH })).toEqual({
		message: franja
	});
	expect(settleDespachosTime({ roles: ['SALES'], time: '10:30', ...MARKED })).toEqual({
		time: '10:30',
		isMarked: true
	});
	expect(settleDespachosTime({ roles: ['SALES'], time: '14:00', ...MARKED })).toHaveProperty(
		'message'
	);
	expect(
		settleDespachosTime({ roles: ['SALES'], time: '10:30', ...MARKED, date: '2026-08-17' })
	).toEqual({ message: franja });
	expect(
		settleDespachosTime({ roles: ['SALES'], time: '14:00', ...MARKED, date: '2026-08-17' })
	).toEqual({ time: '14:00', isMarked: false });
});

const SEASONS = [{ from: '2026-12-23', to: '2027-01-18' }];

test.each([
	{ event: '2026-12-22', pickupDate: '2027-01-19' },
	{ event: '2027-01-05', pickupDate: '2027-01-19' },
	{ event: '2027-01-18', pickupDate: '2027-01-19' }
])('an event on $event picks up after the season, on $pickupDate', ({ event, pickupDate }) => {
	expect(followEventDate(event, UNTYPED, { holidayDates: [], seasons: SEASONS }).pickupDate).toBe(
		pickupDate
	);
});

test('a pickup landing on a festivo right after the season moves past it', () => {
	expect(
		followEventDate('2027-01-05', UNTYPED, {
			holidayDates: ['2027-01-19'],
			seasons: SEASONS
		}).pickupDate
	).toBe('2027-01-20');
});

test('a pickup lands outside two adjacent ranges', () => {
	const adjacent = [...SEASONS, { from: '2027-01-19', to: '2027-01-22' }];
	expect(
		followEventDate('2027-01-05', UNTYPED, { holidayDates: [], seasons: adjacent }).pickupDate
	).toBe('2027-01-25');
});

test('the default delivery inside a season is unchanged, and a typed pickup is untouched', () => {
	const typed = { ...UNTYPED, pickupDate: '2027-01-02', isPickupDateTyped: true };
	expect(followEventDate('2026-12-30', typed, { holidayDates: [], seasons: SEASONS })).toEqual({
		deliveryDate: '2026-12-30',
		pickupDate: '2027-01-02'
	});
});
