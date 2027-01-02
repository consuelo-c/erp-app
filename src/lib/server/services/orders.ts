import { z } from 'zod';
import { TRANSPORTER } from '#lib/contact-labels.ts';
import { addDays } from '#lib/datetime.ts';
import { readTripTimeKind } from '#lib/franja.ts';
import { orderPaymentTarget, paymentOffer } from '#lib/payment-offer.ts';
import {
	clientLockedMessage,
	finishedRefusal,
	incidentRefusal,
	isCancelledOnItsWay,
	isEditableStatus,
	isTripLocked,
	settleDespachosTime,
	settleOrderFormTime,
	isLegalTransition,
	isOtherProduct,
	OPERATIONAL_STATUSES,
	RETAINED_FROM_DEPOSIT,
	roundedDiscountPercent
} from '#lib/orders.ts';
import { ORDER_STATUS_LABELS } from '#lib/labels.ts';
import { transportedByOf } from '#lib/quotes.ts';
import { holdsAnyRole, POLICIES, type Role } from '#lib/roles.ts';
import type { VacationSeason } from '#lib/vacation-seasons.ts';
import { refusedFor, requireRole, type Actor } from '../actor';
import { auditedUpdate, type Row } from '../audit';
import {
	describeOrderEdit,
	describeOrderScheduleChanges,
	type OrderChange
} from '../order-changes';
import {
	fieldsRefusal,
	invalid,
	messageRefusal,
	refusal,
	type Refusal,
	type SaveResult
} from '../result';
import {
	foldedSql,
	IN_IDS_SQL,
	listWhere,
	optional,
	orderBySql,
	PAGE_SIZE,
	paginate,
	searchTextSchema,
	sortFields,
	withThisWeek,
	type Clause
} from '../query';
import { canSeeOrderEdits, filterTimelineForActor } from '../timeline';
import { isRetentionPair, type CashConcept, type PaymentMethod } from './cash';
import {
	BALANCE_DUE_SQL,
	buildMoneyStatement,
	issueRefusal,
	readMoneyFiguresOf,
	RECEIVABLE_SERVICE_DATE_SQL,
	type MoneyStatement
} from './order-money';
import { queryAvailability, type Availability } from './inventory';
import { firstNoteStatements, hasNotesSql, noteStatements, readNotesOf, type Note } from './notes';
import { listCatalogProducts, type CatalogProduct } from './products';
import { findBannedClients, listTransporters, searchClause, type Transporter } from './contacts';
import {
	blankable,
	clientAttributesSchema,
	clientInputShape,
	discountAttributesShape,
	discountInputSchema,
	jsonColumn,
	linesInputSchema,
	orderItemsSchema,
	pesosInputSchema,
	pricedDocuments,
	readDiscount,
	type Basis,
	type ClientAttributes,
	type ClientWrite,
	type DiscountAttributes,
	type DocumentDiscount,
	type EditedFieldsOf,
	type IdQuery,
	type OrderItem,
	type Resolved,
	type SharedColumns
} from './priced-documents';
import {
	freshDraft,
	getConvertibleQuote,
	quoteLinkStatements,
	type QuoteDuplicate
} from './quotes';
import { accountingRefusal, readFreeze } from './billing-freeze';
import { COMPANY_SETTINGS, readSettings, type CompanySettings } from './settings';

export const ORDER_STATUSES = [
	'CONFIRMED',
	'PICKED',
	'OUT_FOR_DELIVERY',
	'DELIVERED',
	'OUT_FOR_PICKUP',
	'COMPLETED',
	'CANCELLED'
] as const;

export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const DELIVERY_METHODS = ['COMPANY_DELIVERY', 'CLIENT_PICKUP', 'EXTERNAL_CARRIER'] as const;
export const RETURN_METHODS = ['COMPANY_PICKUP', 'CLIENT_RETURN', 'EXTERNAL_CARRIER'] as const;

export type DeliveryMethod = (typeof DELIVERY_METHODS)[number];
export type ReturnMethod = (typeof RETURN_METHODS)[number];

function isExternalCarrier(method: string): boolean {
	return 'EXTERNAL_CARRIER' === method;
}

const PICKUP_BEFORE_DELIVERY = 'La entrega no puede ser después de la recogida';

const idSchema = z.number().int().positive();
const pesosSchema = z.number().int().min(0);
const textSchema = z.string().min(1);
const clockTimeSchema = z.iso.time({ precision: -1 });

const carrierSchema = z.strictObject({
	id: idSchema,
	name: textSchema,
	phone: textSchema.nullable(),
	whatsapp: textSchema.nullable()
});

function isCarrierOnlyExternal(trip: { method: string; carrier: unknown }): boolean {
	return isExternalCarrier(trip.method) === (null !== trip.carrier);
}

function tripShape<Methods extends readonly [string, ...string[]]>(methods: Methods) {
	return {
		method: z.enum(methods),
		time: clockTimeSchema.nullable(),
		driver_set: z.literal(true).optional(),
		address_1: textSchema,
		address_2: textSchema.nullable(),
		carrier: carrierSchema.nullable()
	};
}

function tripSchema<Methods extends readonly [string, ...string[]]>(methods: Methods) {
	return z
		.strictObject(tripShape(methods))
		.refine(isCarrierOnlyExternal, 'Only an external carrier is a carrier');
}

function editedTripSchema<Methods extends readonly [string, ...string[]]>(methods: Methods) {
	return z
		.strictObject({ ...tripShape(methods), notes: textSchema.nullable().optional() })
		.refine(isCarrierOnlyExternal, 'Only an external carrier is a carrier');
}

export const deliveryAttributesSchema = tripSchema(DELIVERY_METHODS);
export const pickupAttributesSchema = tripSchema(RETURN_METHODS);

export const orderAttributesSchema = z.strictObject({
	parent_order_id: idSchema.optional(),
	observations: textSchema.optional(),
	...discountAttributesShape
});

export type Carrier = z.infer<typeof carrierSchema>;
export type DeliveryAttributes = z.infer<typeof deliveryAttributesSchema>;
export type PickupAttributes = z.infer<typeof pickupAttributesSchema>;
export type OrderAttributes = z.infer<typeof orderAttributesSchema>;

function tripInputSchema<Methods extends readonly [string, ...string[]]>(
	methods: Methods,
	message: string
) {
	return z
		.object({
			method: z.enum(methods, message),
			time: z.iso
				.time({ precision: -1, error: 'Escribe la hora como 2:30 p.m.' })
				.nullable()
				.default(null),
			address_1: z.string('Escribe la dirección').trim().min(1, 'Escribe la dirección'),
			address_2: blankable,
			carrier_id: idSchema.nullable().default(null)
		})
		.refine((trip) => !isExternalCarrier(trip.method) || null !== trip.carrier_id, {
			message: 'Escoge el transportador',
			path: ['carrier_id']
		});
}

const orderInputSchema = z
	.object({
		...clientInputShape,
		event_date: z.iso.date('Escoge la fecha del evento'),
		delivery_date: z.iso.date('Escoge la fecha de entrega'),
		pickup_date: z.iso.date('Escoge la fecha de recogida'),
		rental_days: z.number('Escribe los días cobrados').int().min(1, 'Se cobra al menos un día'),
		delivery_attributes: tripInputSchema(DELIVERY_METHODS, 'Escoge cómo se entrega'),
		pickup_attributes: tripInputSchema(RETURN_METHODS, 'Escoge cómo se recoge'),
		order_items: linesInputSchema,
		discount_percent: discountInputSchema,
		transport_cost: pesosInputSchema(
			'Escribe el transporte: 0 si no se cobra',
			'Escribe el transporte en pesos'
		),
		deposit_amount: pesosInputSchema(
			'Escribe el depósito: 0 si no se pide',
			'Escribe el depósito en pesos'
		),
		observations: blankable,
		note: z.string().optional()
	})
	.refine((order) => order.delivery_date <= order.pickup_date, {
		message: PICKUP_BEFORE_DELIVERY,
		path: ['delivery_date']
	});

type OrderInput = z.output<typeof orderInputSchema>;
type TripInput = OrderInput['delivery_attributes'] | OrderInput['pickup_attributes'];
type LineInput = OrderInput['order_items'][number];
type Trip = Omit<DeliveryAttributes, 'method'> & { method: string };

export type Order = DocumentDiscount & {
	id: number;
	status: OrderStatus;
	hasIncident: boolean;
	clientId: number;
	client: ClientAttributes;
	eventDate: string;
	deliveryDate: string;
	pickupDate: string;
	rentalDays: number;
	delivery: DeliveryAttributes;
	pickup: PickupAttributes;
	items: OrderItem[];
	itemsTotal: number;
	transportCost: number;
	orderTotal: number;
	depositAmount: number;
	observations: string | null;
	parentOrderId: number | null;
	receivableId: number | null;
};

type OwnColumns = {
	event_date: string;
	delivery_date: string;
	pickup_date: string;
	delivery_attributes: string;
	pickup_attributes: string;
	deposit_amount: number;
	attributes: string;
};

type Columns = SharedColumns<'order_items', 'order_total'> & OwnColumns;

type OrderRow = Omit<Columns, 'client_id' | 'transport_cost'> & {
	id: number;
	client_id: number;
	transport_cost: number;
	status: OrderStatus;
	has_incident: number;
	receivable_id: number | null;
};

const SELECT_ORDER = `select id, status, has_incident, client_id, event_date, delivery_date,
	pickup_date, rental_days, client_attributes, delivery_attributes, pickup_attributes, order_items,
	items_total, transport_cost, order_total, deposit_amount, attributes, receivable_id
	from orders`;

const NOT_A_CARRIER = 'Escoge un transportador de la lista';

function toOrder(row: OrderRow): Order {
	const attributes = orderAttributesSchema.parse(JSON.parse(row.attributes));
	return {
		id: row.id,
		status: row.status,
		hasIncident: 1 === row.has_incident,
		clientId: row.client_id,
		client: clientAttributesSchema.parse(JSON.parse(row.client_attributes)),
		eventDate: row.event_date,
		deliveryDate: row.delivery_date,
		pickupDate: row.pickup_date,
		rentalDays: row.rental_days,
		delivery: deliveryAttributesSchema.parse(JSON.parse(row.delivery_attributes)),
		pickup: pickupAttributesSchema.parse(JSON.parse(row.pickup_attributes)),
		items: orderItemsSchema.parse(JSON.parse(row.order_items)),
		itemsTotal: row.items_total,
		...readDiscount(attributes),
		transportCost: row.transport_cost,
		orderTotal: row.order_total,
		depositAmount: row.deposit_amount,
		observations: attributes.observations ?? null,
		parentOrderId: attributes.parent_order_id ?? null,
		receivableId: row.receivable_id
	};
}

const NOT_FOUND: Refusal = messageRefusal('Ese pedido no existe');

const ORDER_EDITED_FIELDS = {
	event_date: z.iso.date().optional(),
	delivery_date: z.iso.date().optional(),
	pickup_date: z.iso.date().optional(),
	rental_days: z.number().int().optional(),
	discount: pesosSchema.optional(),
	transport_cost: pesosSchema.optional(),
	deposit_amount: pesosSchema.optional(),
	delivery_attributes: jsonColumn(editedTripSchema(DELIVERY_METHODS)),
	pickup_attributes: jsonColumn(editedTripSchema(RETURN_METHODS)),
	attributes: jsonColumn(orderAttributesSchema.extend({ notes: textSchema.optional() }))
};

export type EditedFields = EditedFieldsOf<'order_items', typeof ORDER_EDITED_FIELDS>;

const orders = pricedDocuments({
	table: 'orders',
	entityType: 'ORDER',
	linesColumn: 'order_items',
	totalColumn: 'order_total',
	select: SELECT_ORDER,
	toDocument: toOrder,
	notFound: NOT_FOUND,
	editedFields: ORDER_EDITED_FIELDS,
	timelineColumns: {
		status: "json_extract(after, '$.status')",
		fromStatus: "json_extract(before, '$.status')",
		reason: 'reason',
		receivableId:
			"coalesce(json_extract(after, '$.receivable_id'), json_extract(before, '$.receivable_id'))",
		depositReceiver: `(select contacts.full_name from employees join contacts on contacts.id = employees.contact_id
			where employees.id = json_extract(after, '$.deposit_receiver_employee_id'))`
	}
});

function findRow(db: D1Database, id: number): Promise<OrderRow | null> {
	return orders.findRow(db, id);
}

async function snapshotCarrier(
	db: D1Database,
	carrierId: number,
	current: Carrier | null
): Promise<Carrier | null> {
	if (carrierId === current?.id) {
		return current;
	}
	return db
		.prepare(
			`select id, full_name as name, phone, whatsapp from contacts where id = ?
			and exists (select 1 from json_each(contacts.labels) where value = ?)`
		)
		.bind(carrierId, TRANSPORTER)
		.first<Carrier>();
}

async function resolveTrip(
	db: D1Database,
	trip: TripInput,
	current: Trip | null
): Promise<Trip | null> {
	const { carrier_id, ...details } = trip;
	if (!isExternalCarrier(trip.method)) {
		return { ...details, carrier: null };
	}
	const carrier = await snapshotCarrier(db, carrier_id ?? 0, current?.carrier ?? null);
	return null === carrier ? null : { ...details, carrier };
}

type OwnResolved = {
	delivery: Trip;
	pickup: Trip;
	parentOrderId: number | null;
	discount: DiscountAttributes;
};

function ownColumns(order: OrderInput, resolved: OwnResolved): OwnColumns {
	const attributes = {
		parent_order_id: resolved.parentOrderId ?? undefined,
		observations: order.observations ?? undefined,
		...resolved.discount
	};
	return {
		event_date: order.event_date,
		delivery_date: order.delivery_date,
		pickup_date: order.pickup_date,
		delivery_attributes: JSON.stringify(deliveryAttributesSchema.parse(resolved.delivery)),
		pickup_attributes: JSON.stringify(pickupAttributesSchema.parse(resolved.pickup)),
		deposit_amount: order.deposit_amount,
		attributes: JSON.stringify(orderAttributesSchema.parse(attributes))
	};
}

type TimeBasis = { actor: Actor; before: Order | null };

function creation(actor: Actor): TimeBasis {
	return { actor, before: null };
}

type TripTime = Pick<Trip, 'time' | 'driver_set'>;

type TripKindName = 'delivery' | 'pickup';

type TripForm = { date: string | null; time: string | null };

type TripFields = {
	delivery_date: string | null;
	pickup_date: string | null;
	delivery_attributes: { time: string | null };
	pickup_attributes: { time: string | null };
};

function tripFormOf(order: TripFields, kind: TripKindName): TripForm {
	return { date: order[`${kind}_date`], time: order[`${kind}_attributes`].time };
}

function keptTrip(
	kind: TripKindName,
	{ form, before }: { form: TripForm; before: Order }
): TripTime | Refusal {
	if (form.date !== before[`${kind}Date`]) {
		return messageRefusal(TRIP_LOCKED[kind], `${kind}_date`);
	}
	const { time, driver_set: marked } = before[kind];
	if (time !== form.time) {
		return refusal(`${kind}_attributes.time`, TRIP_LOCKED[kind]);
	}
	return withMark(time, true === marked);
}

function withMark(time: string | null, isMarked: boolean): TripTime {
	return isMarked ? { time, driver_set: true } : { time };
}

function settleTrip(
	kind: TripKindName,
	form: TripForm,
	{ actor, before }: TimeBasis
): TripTime | Refusal {
	if (null !== before && isTripLocked(kind, before.status, actor.roles)) {
		return keptTrip(kind, { form, before });
	}
	const settled = settleOrderFormTime({
		time: form.time,
		was:
			null === before
				? null
				: { time: before[kind].time, isMarked: true === before[kind].driver_set }
	});
	if ('message' in settled) {
		return refusal(`${kind}_attributes.time`, settled.message);
	}
	return withMark(settled.time, settled.isMarked);
}

function settleTrips(
	forms: { delivery: TripForm; pickup: TripForm },
	basis: TimeBasis
): { delivery: TripTime; pickup: TripTime } | Refusal {
	const delivery = settleTrip('delivery', forms.delivery, basis);
	const pickup = settleTrip('pickup', forms.pickup, basis);
	if ('ok' in delivery && 'ok' in pickup) {
		return fieldsRefusal({ ...delivery.errors, ...pickup.errors });
	}
	if ('ok' in delivery) {
		return delivery;
	}
	return 'ok' in pickup ? pickup : { delivery, pickup };
}

const looseTextSchema = z.string().nullable().catch(null);
const looseTripSchema = z.object({ time: looseTextSchema }).catch({ time: null });
const looseFormSchema = z
	.object({
		delivery_date: looseTextSchema,
		pickup_date: looseTextSchema,
		delivery_attributes: looseTripSchema,
		pickup_attributes: looseTripSchema
	})
	.catch({
		delivery_date: null,
		pickup_date: null,
		delivery_attributes: { time: null },
		pickup_attributes: { time: null }
	});

function invalidOrder(error: z.ZodError, form: unknown, basis: TimeBasis): Refusal {
	const loose = looseFormSchema.parse(form);
	const trips = { delivery: tripFormOf(loose, 'delivery'), pickup: tripFormOf(loose, 'pickup') };
	const times = settleTrips(trips, basis);
	const schemaRefusal = invalid(error);
	return 'ok' in times
		? fieldsRefusal({ ...times.errors, ...schemaRefusal.errors })
		: schemaRefusal;
}

async function resolveTrips(
	db: D1Database,
	order: OrderInput,
	basis: OrderBasis
): Promise<{ delivery: Trip; pickup: Trip } | Refusal> {
	const { current } = basis;
	const delivery = await resolveTrip(db, order.delivery_attributes, current?.delivery ?? null);
	if (null === delivery) {
		return refusal('delivery_attributes.carrier_id', NOT_A_CARRIER);
	}
	const pickup = await resolveTrip(db, order.pickup_attributes, current?.pickup ?? null);
	if (null === pickup) {
		return refusal('pickup_attributes.carrier_id', NOT_A_CARRIER);
	}
	const forms = { delivery: tripFormOf(order, 'delivery'), pickup: tripFormOf(order, 'pickup') };
	const times = settleTrips(forms, basis.time);
	if ('ok' in times) {
		return times;
	}
	return {
		delivery: { ...delivery, ...times.delivery },
		pickup: { ...pickup, ...times.pickup }
	};
}

type ResolvedOrder = Resolved<Columns>;

type OrderBasis = Omit<Basis, 'current'> & { current: Order | null; time: TimeBasis };

async function resolveColumns(
	db: D1Database,
	order: OrderInput,
	basis: OrderBasis
): Promise<ResolvedOrder | Refusal> {
	const resolved = await orders.resolve(db, order, {
		basis,
		own: () => resolveTrips(db, order, basis)
	});
	if ('ok' in resolved) {
		return resolved;
	}
	const { columns, newClient, own: trips, discount } = resolved;
	const parentOrderId = basis.current?.parentOrderId ?? null;
	const own = ownColumns(order, { ...trips, parentOrderId, discount });
	return { columns: { ...columns, ...own }, newClient };
}

export async function getOrder(
	db: D1Database,
	id: number,
	actor: Actor | null
): Promise<Order | null> {
	requireRole(actor, POLICIES.orders);
	return orders.read(db, id);
}

export async function getOrderByToken(db: D1Database, token: unknown): Promise<Order | null> {
	return orders.readByToken(db, token);
}

type NewOrder = {
	resolved: ResolvedOrder;
	status: OrderStatus;
	followUps?: (idQuery: IdQuery) => D1PreparedStatement[];
};

async function insertOrder(
	db: D1Database,
	actor: Actor,
	{ resolved, status, followUps }: NewOrder
): Promise<SaveResult<{ id: number }>> {
	const id = await orders.insert(db, actor, { ...resolved, extra: { status }, followUps });
	return { ok: true, id };
}

export type ShortageWarning = Refusal & { shortages: Shortage[] };

const conversionInputSchema = z.object({
	quote: z.unknown(),
	order: z.unknown(),
	force: z.boolean().default(false)
});

function readConversion(input: unknown): z.output<typeof conversionInputSchema> {
	const parsed = conversionInputSchema.safeParse(input);
	return parsed.success ? parsed.data : { quote: null, order: null, force: false };
}

export async function convertQuote(
	db: D1Database,
	input: unknown,
	actor: Actor | null
): Promise<SaveResult<{ id: number }> | ShortageWarning> {
	requireRole(actor, POLICIES.orders);
	const { quote: quoteId, order: form, force } = readConversion(input);
	const quote = await getConvertibleQuote(db, quoteId, actor);
	if ('ok' in quote) {
		return quote;
	}
	const order = orderInputSchema.safeParse(form);
	if (!order.success) {
		return invalidOrder(order.error, form, creation(actor));
	}
	const basis = { current: null, frozenItems: quote.items, time: creation(actor) };
	const resolved = await resolveColumns(db, order.data, basis);
	if ('ok' in resolved) {
		return resolved;
	}
	const shortages = force ? [] : await findShortages(db, readColumnsStock(resolved.columns));
	if (0 < shortages.length) {
		return { ok: false, message: '', errors: {}, shortages };
	}
	const followUps = (idQuery: IdQuery) => [
		...firstNoteStatements(db, { subject: 'ORDER', text: order.data.note }, actor),
		...quoteLinkStatements(db, actor, { quote, idQuery })
	];
	return insertOrder(db, actor, { resolved, status: 'CONFIRMED', followUps });
}

const requoteIdSchema = z.coerce.number().int().positive();

export async function getOrderRequote(
	db: D1Database,
	id: unknown,
	actor: Actor | null
): Promise<QuoteDuplicate | null> {
	requireRole(actor, POLICIES.quotes);
	const orderId = requoteIdSchema.safeParse(id);
	const order = orderId.success ? await orders.read(db, orderId.data) : null;
	if (null === order) {
		return null;
	}
	const { clientId, client, rentalDays, items, discount, discountPercent, transportCost } = order;
	const { address_1: address1, address_2: address2 } = order.delivery;
	const transportedBy = transportedByOf(order.delivery.method);
	const money = { discount, discountPercent, transportCost };
	const terms = { clientId, client, rentalDays, items, ...money, observations: null };
	const fresh = await freshDraft(db, { ...terms, address1, address2, transportedBy });
	return { source: { kind: 'ORDER', id: order.id }, ...fresh };
}

type OrderDetailParts = Order & { money: MoneyStatement; cancellation: Cancellation | null };

export type OrderAllows = {
	edit: string | null;
	extend: string | null;
	cancel: string | null;
	correctStatus: string | null;
	payment: string | null;
	receivable: string | null;
	despachos: string | null;
	clientLink: string | null;
	incident: string | null;
	setResponsible: string | null;
};

function statusEditRefusal(actor: Actor, status: OrderStatus): string | null {
	if (isEditableStatus(status, actor.roles)) {
		return null;
	}
	return 'CANCELLED' === status
		? 'Un pedido cancelado no se puede editar.'
		: 'Un pedido en recogida o completado solo lo editan Gerente o Admin.';
}

function editRefusal(actor: Actor, order: Pick<Order, 'status'>): string | null {
	return refusedFor(actor, POLICIES.orders, statusEditRefusal(actor, order.status));
}

function extendRefusal(actor: Actor, order: Pick<Order, 'status'>): string | null {
	return refusedFor(
		actor,
		POLICIES.orders,
		'DELIVERED' === order.status ? null : 'Solo un pedido entregado se puede extender.'
	);
}

function transitionRefusal(order: Order, to: OrderStatus): string | null {
	const methods = { deliveryMethod: order.delivery.method, returnMethod: order.pickup.method };
	return isLegalTransition({ from: order.status, to, ...methods })
		? null
		: 'El pedido no puede pasar a ese estado desde el que tiene.';
}

function cancelStateRefusal(order: Order): string | null {
	if (null === transitionRefusal(order, 'CANCELLED')) {
		return null;
	}
	return 'CANCELLED' === order.status
		? 'El pedido ya está cancelado.'
		: `Un pedido ${ORDER_STATUS_LABELS[order.status].toLowerCase()} no se puede cancelar.`;
}

function cancelRefusal(actor: Actor, order: Order): string | null {
	return refusedFor(actor, POLICIES.orders, cancelStateRefusal(order));
}

function paymentRefusal(actor: Actor, order: OrderDetailParts): string | null {
	const offer = paymentOffer(actor, orderPaymentTarget(order));
	return offer.ok ? null : offer.message;
}

function despachosRefusal(order: Pick<Order, 'status'> & { cancellation: Cancellation | null }) {
	return 'CANCELLED' !== order.status || isCancelledOnItsWay(order.cancellation)
		? null
		: 'El pedido se canceló antes de salir.';
}

function allowsFor(actor: Actor, order: OrderDetailParts): OrderAllows {
	return {
		edit: editRefusal(actor, order),
		extend: extendRefusal(actor, order),
		cancel: cancelRefusal(actor, order),
		correctStatus: refusedFor(actor, POLICIES.correctsOrderStatus, null),
		payment: paymentRefusal(actor, order),
		receivable: refusedFor(actor, POLICIES.receivables, issueRefusal(order)),
		despachos: despachosRefusal(order),
		clientLink: refusedFor(actor, POLICIES.orders, null),
		incident: incidentRefusal(order),
		setResponsible: refusedFor(actor, POLICIES.incidents, null)
	};
}

export type Billing = {
	receivableId: number;
	clientId: number;
	hasOtherOrders: boolean;
	serviceDate: string;
	lastOpenDay: string;
	isInAccounting: boolean;
};

async function findBilling(
	db: D1Database,
	{ id, receivable_id: receivableId }: Pick<OrderRow, 'id' | 'receivable_id'>
): Promise<Billing | null> {
	if (null === receivableId) {
		return null;
	}
	const row = await db
		.prepare(
			`select client_id as clientId, ${RECEIVABLE_SERVICE_DATE_SQL} as serviceDate, exists (select 1 from orders
			where receivable_id = receivables.id and id <> ?) as hasOtherOrders
			from receivables where id = ?`
		)
		.bind(id, receivableId)
		.first<{ clientId: number; serviceDate: string; hasOtherOrders: number }>();
	if (null === row) {
		return null;
	}
	return {
		receivableId,
		...row,
		hasOtherOrders: 1 === row.hasOtherOrders,
		...(await readFreeze(db, row.serviceDate))
	};
}

export async function getOrderBilling(
	db: D1Database,
	order: Pick<Order, 'id' | 'receivableId'>,
	actor: Actor | null
): Promise<Billing | null> {
	requireRole(actor, POLICIES.orders);
	return findBilling(db, { id: order.id, receivable_id: order.receivableId });
}

function billingStatements(
	db: D1Database,
	actor: Actor,
	{ billing, edit }: { billing: Billing; edit: ClientWrite }
): D1PreparedStatement[] {
	const write = {
		table: 'receivables',
		entityType: 'RECEIVABLE',
		actor,
		id: billing.receivableId,
		current: { client_id: billing.clientId }
	};
	if ('client_id' in edit.computed) {
		const computed = { client_id: { ...edit.computed.client_id, isLogged: true } };
		return auditedUpdate(db, { ...write, changes: {}, computed });
	}
	return auditedUpdate(db, { ...write, changes: { client_id: edit.values.client_id ?? null } });
}

function clientChangeRefusal(
	billing: Billing | null,
	{ row, order }: { row: OrderRow; order: OrderInput }
): Refusal | null {
	return null !== billing && billing.hasOtherOrders && order.client_id !== row.client_id
		? refusal('client_id', clientLockedMessage(billing.receivableId))
		: null;
}

function changedLines(posted: LineInput[], saved: OrderItem[]): string[] {
	if (posted.length !== saved.length) {
		return ['order_items'];
	}
	return posted.flatMap((line, index) => {
		const item = saved[index];
		const field = (name: string) => `order_items.${index}.${name}`;
		if (line.product_id !== item.product_id) {
			return [field('product_id')];
		}
		const changed: string[] = [];
		if (isOtherProduct(line) && line.name !== item.name) {
			changed.push(field('name'));
		}
		if (line.qty !== item.qty) {
			changed.push(field('qty'));
		}
		if (line.unit_price !== item.unit_price) {
			changed.push(field('unit_price'));
		}
		return changed;
	});
}

function shownDiscountPercent(saved: Order): number {
	const itemsTotal = saved.items.reduce((sum, item) => sum + item.line_total, 0);
	return saved.discountPercent ?? roundedDiscountPercent(saved.discount, itemsTotal);
}

function changedBilledFields(order: OrderInput, saved: Order): string[] {
	const changed = changedLines(order.order_items, saved.items);
	const scalars = [
		['client_id', order.client_id, saved.clientId],
		['event_date', order.event_date, saved.eventDate],
		['rental_days', order.rental_days, saved.rentalDays],
		['transport_cost', order.transport_cost, saved.transportCost],
		['discount_percent', order.discount_percent, shownDiscountPercent(saved)]
	] as const;
	return [
		...scalars.filter(([, posted, kept]) => posted !== kept).map(([name]) => name),
		...changed
	];
}

function keepBilled(resolved: ResolvedOrder, { row, document }: EditedOrder): ResolvedOrder {
	const attributes = orderAttributesSchema.parse(JSON.parse(resolved.columns.attributes));
	const kept = {
		...attributes,
		discount_percent: document.discountPercent ?? undefined,
		discount: 0 === document.discount ? undefined : document.discount
	};
	const billed = {
		client_id: row.client_id,
		event_date: row.event_date,
		order_items: row.order_items,
		rental_days: row.rental_days,
		items_total: row.items_total,
		transport_cost: row.transport_cost,
		order_total: row.order_total,
		attributes: JSON.stringify(orderAttributesSchema.parse(kept))
	};
	return { ...resolved, columns: { ...resolved.columns, ...billed } };
}

type EditedOrder = { row: OrderRow; document: Order };

function withBillingFollowUps(
	db: D1Database,
	actor: Actor,
	{
		resolved,
		billing,
		changesClient
	}: {
		resolved: ResolvedOrder;
		billing: Billing | null;
		changesClient: boolean;
	}
) {
	if (null === billing || !changesClient) {
		return resolved;
	}
	const followUps = (edit: ClientWrite) => billingStatements(db, actor, { billing, edit });
	return { ...resolved, followUps };
}

function frozenRefusal(
	billing: Billing | null,
	{ order, current }: { order: OrderInput; current: Order }
): Refusal | null {
	if (null === billing || !billing.isInAccounting) {
		return null;
	}
	const changed = changedBilledFields(order, current);
	return 0 < changed.length ? accountingRefusal(billing.receivableId, changed) : null;
}

async function prepareEdit(
	db: D1Database,
	actor: Actor,
	{ order, edited }: { order: OrderInput; edited: EditedOrder }
) {
	const { row, document: current } = edited;
	const notEditable = editRefusal(actor, current);
	if (null !== notEditable) {
		return messageRefusal(notEditable);
	}
	const billing = await findBilling(db, row);
	const changesClient = order.client_id !== row.client_id;
	const refused =
		frozenRefusal(billing, { order, current }) ?? clientChangeRefusal(billing, { row, order });
	if (null !== refused) {
		return refused;
	}
	const time = { actor, before: current };
	const resolved = await resolveColumns(db, order, { current, frozenItems: current.items, time });
	if ('ok' in resolved) {
		return resolved;
	}
	const kept = billing?.isInAccounting ? keepBilled(resolved, edited) : resolved;
	return withBillingFollowUps(db, actor, { resolved: kept, billing, changesClient });
}

function invalidEdit(
	error: z.ZodError,
	{ input, actor, document }: { input: unknown; actor: Actor; document: Order }
): Refusal {
	const notEditable = editRefusal(actor, document);
	if (null !== notEditable) {
		return messageRefusal(notEditable);
	}
	return invalidOrder(error, input, { actor, before: document });
}

export async function updateOrder(
	db: D1Database,
	input: unknown,
	actor: Actor | null
): Promise<SaveResult<{ id: number }>> {
	requireRole(actor, POLICIES.orders);
	const prepare = (order: OrderInput, edited: EditedOrder) =>
		prepareEdit(db, actor, { order, edited });
	const refuseUnparsed = (error: z.ZodError, { document }: EditedOrder) =>
		invalidEdit(error, { input, actor, document });
	return orders.update(db, {
		input,
		actor,
		edit: { inputSchema: orderInputSchema, invalid: refuseUnparsed, prepare }
	});
}

const extensionInputSchema = z.object({ parent_order_id: z.coerce.number().int().positive() });

function exceedsOriginal(lines: LineInput[], original: Order): Refusal | null {
	const held = new Map(original.items.map((item) => [item.product_id, item.qty]));
	for (const [index, line] of lines.entries()) {
		if (isOtherProduct(line)) {
			return refusal(`order_items.${index}.product_id`, 'Se vendió: no se extiende');
		}
		const qty = held.get(line.product_id);
		if (undefined === qty) {
			return refusal(`order_items.${index}.product_id`, `No está en el pedido #${original.id}`);
		}
		if (line.qty > qty) {
			return refusal(
				`order_items.${index}.qty`,
				`Máximo ${qty}, lo que tiene el pedido #${original.id}`
			);
		}
	}
	return null;
}

async function findExtendable(
	db: D1Database,
	actor: Actor,
	input: unknown
): Promise<Order | Refusal> {
	const parsed = extensionInputSchema.safeParse(input);
	if (!parsed.success) {
		return invalid(parsed.error);
	}
	const row = await findRow(db, parsed.data.parent_order_id);
	if (null === row) {
		return NOT_FOUND;
	}
	const original = toOrder(row);
	const notExtendable = extendRefusal(actor, original);
	return null === notExtendable ? original : messageRefusal(notExtendable);
}

export async function createExtension(
	db: D1Database,
	input: unknown,
	actor: Actor | null
): Promise<SaveResult<{ id: number }>> {
	requireRole(actor, POLICIES.orders);
	const original = await findExtendable(db, actor, input);
	if ('ok' in original) {
		return original;
	}
	const deliveryDate = addDays(original.pickupDate, 1);
	const form = { ...(input as object), delivery_date: deliveryDate };
	const parsed = orderInputSchema.safeParse(form);
	if (!parsed.success) {
		return invalidOrder(parsed.error, form, creation(actor));
	}
	const exceeded = exceedsOriginal(parsed.data.order_items, original);
	if (null !== exceeded) {
		return exceeded;
	}
	const current = { ...original, parentOrderId: original.id };
	const basis = { current, frozenItems: original.items, time: creation(actor) };
	const resolved = await resolveColumns(db, parsed.data, basis);
	if ('ok' in resolved) {
		return resolved;
	}
	const followUps = () =>
		firstNoteStatements(db, { subject: 'ORDER', text: parsed.data.note }, actor);
	return insertOrder(db, actor, { resolved, status: 'DELIVERED', followUps });
}

const editedOrderSchema = z.coerce.number().int().positive().nullable().default(null);

const tripDatesSchema = z
	.object({
		order_id: editedOrderSchema,
		delivery_date: z.iso.date(),
		pickup_date: z.iso.date()
	})
	.refine((trips) => trips.delivery_date <= trips.pickup_date, 'The pickup is before the delivery');

const availabilitySchema = tripDatesSchema.safeExtend({
	product_ids: z.array(z.coerce.number().int().positive()).nullable().default(null)
});

export async function getAvailability(
	db: D1Database,
	input: unknown,
	actor: Actor | null
): Promise<Availability[]> {
	requireRole(actor, POLICIES.orders);
	return queryAvailability(db, availabilitySchema.parse(input));
}

export type TripKind = 'DELIVERY' | 'PICKUP';

export type HolidayWarning = { trip: TripKind; date: string; label: string };

export type OrderWarnings = { holidays: HolidayWarning[] };

const warningsSchema = tripDatesSchema;

type TripSlot = { trip: TripKind; date: string };

async function findHolidayWarnings(db: D1Database, slots: TripSlot[]): Promise<HolidayWarning[]> {
	const { PAYROLL_HOLIDAYS: holidays } = await readSettings(db, ['PAYROLL_HOLIDAYS']);
	return slots.flatMap(({ trip, date }) =>
		holidays.filter((holiday) => date === holiday.date).map(({ label }) => ({ trip, date, label }))
	);
}

export async function getOrderWarnings(
	db: D1Database,
	input: unknown,
	actor: Actor | null
): Promise<OrderWarnings> {
	requireRole(actor, POLICIES.orders);
	return findWarnings(db, warningsSchema.parse(input));
}

type Trips = z.output<typeof warningsSchema>;

async function findWarnings(db: D1Database, trips: Trips): Promise<OrderWarnings> {
	const slots: TripSlot[] = [
		{ trip: 'DELIVERY', date: trips.delivery_date },
		{ trip: 'PICKUP', date: trips.pickup_date }
	];
	return { holidays: await findHolidayWarnings(db, slots) };
}

export type OrderSchedule = { availability: Availability[]; warnings: OrderWarnings };

export async function checkOrderSchedule(
	db: D1Database,
	input: unknown,
	actor: Actor | null
): Promise<OrderSchedule | null> {
	requireRole(actor, POLICIES.orders);
	const parsed = warningsSchema.safeParse(input);
	if (!parsed.success) {
		return null;
	}
	const [availability, warnings] = await Promise.all([
		queryAvailability(db, { ...parsed.data, product_ids: null }),
		findWarnings(db, parsed.data)
	]);
	return { availability, warnings };
}

const transitionSchema = z.object({ id: z.coerce.number().int().positive() });

const cancellationSchema = transitionSchema.extend({
	reason: z.string('Escribe el motivo').trim().min(1, 'Escribe el motivo de la cancelación')
});

const advanceSchema = transitionSchema.extend({
	status: z.enum(OPERATIONAL_STATUSES, 'Escoge el estado'),
	notes: z.string().trim().optional()
});

type Transition = {
	id: number;
	to: OrderStatus;
	action: string;
	reason?: string;
	notes?: string;
	logged?: { before: Row; after: Row };
};

function transitionStatements(
	db: D1Database,
	actor: Actor,
	{ row, transition }: { row: OrderRow; transition: Transition }
): D1PreparedStatement[] {
	const { id, to, notes, ...event } = transition;
	const write = { table: 'orders', entityType: 'ORDER', actor, id, current: row };
	return [
		...auditedUpdate(db, { ...write, ...event, changes: { status: to } }),
		...noteStatements(db, { subject: 'ORDER', id, text: notes }, actor)
	];
}

async function applyTransition(
	db: D1Database,
	actor: Actor,
	{ transition, refuse }: { transition: Transition; refuse: (order: Order) => string | null }
): Promise<SaveResult<{ id: number }>> {
	const row = await findRow(db, transition.id);
	if (null === row) {
		return NOT_FOUND;
	}
	const refused = refuse(toOrder(row));
	if (null !== refused) {
		return messageRefusal(refused);
	}
	await db.batch(transitionStatements(db, actor, { row, transition }));
	return { ok: true, id: transition.id };
}

const NO_TRIPS_LEFT = 'Ya no hay viajes por programar.';

export function reschedulableTrips(
	status: OrderStatus,
	roles: readonly Role[]
): { delivery: boolean; pickup: boolean } {
	return {
		delivery: !isTripLocked('delivery', status, roles),
		pickup: !isTripLocked('pickup', status, roles)
	};
}

function rescheduleStateRefusal(status: OrderStatus, roles: readonly Role[]): string | null {
	const trips = reschedulableTrips(status, roles);
	return trips.delivery || trips.pickup ? null : NO_TRIPS_LEFT;
}

const TRIP_LOCKED = {
	delivery: 'La entrega ya no se puede reprogramar.',
	pickup: 'La recogida ya no se puede reprogramar.'
};

const typedTimeSchema = z.iso.time({ precision: -1, error: 'Escribe la hora' });

const rescheduleSchema = z.object({
	id: idSchema,
	delivery_date: z.iso.date('Escoge la fecha de entrega').optional(),
	delivery_time: typedTimeSchema.nullable().optional(),
	pickup_date: z.iso.date('Escoge la fecha de recogida').optional(),
	pickup_time: typedTimeSchema.nullable().optional()
});

type Reschedule = z.infer<typeof rescheduleSchema>;

type TripChange = { date: string; trip: Trip };

type TypedTime = { settled: { time: string; isMarked: boolean } | null; isChanged: boolean };

function typedTripTime(
	kind: TripKindName,
	typedTime: string | null | undefined,
	was: Trip
): TypedTime | Refusal {
	const settled =
		undefined === typedTime
			? null
			: settleDespachosTime({
					time: typedTime,
					was: { time: was.time, isMarked: true === was.driver_set }
				});
	if (null !== settled && 'message' in settled) {
		return refusal(`${kind}_time`, settled.message);
	}
	const isRetypedFranja = 'FRANJA' === readTripTimeKind(was);
	return { settled, isChanged: null !== settled && (settled.time !== was.time || isRetypedFranja) };
}

function tripChange(
	kind: TripKindName,
	{ order, input, actor }: { order: Order; input: Reschedule; actor: Actor }
): TripChange | Refusal | null {
	const was = { date: order[`${kind}Date`], trip: order[kind] };
	const date = input[`${kind}_date`] ?? was.date;
	const time = typedTripTime(kind, input[`${kind}_time`], was.trip);
	if ('ok' in time) {
		return time;
	}
	if (date === was.date && !time.isChanged) {
		return null;
	}
	if (isTripLocked(kind, order.status, actor.roles)) {
		return messageRefusal(TRIP_LOCKED[kind], `${kind}_date`);
	}
	const trip =
		null === time.settled ? was.trip : { ...was.trip, ...withMark(time.settled.time, true) };
	return { date, trip };
}

function tripColumns(kind: 'delivery' | 'pickup', { date, trip }: TripChange): Row {
	const schema = 'delivery' === kind ? deliveryAttributesSchema : pickupAttributesSchema;
	return { [`${kind}_date`]: date, [`${kind}_attributes`]: JSON.stringify(schema.parse(trip)) };
}

function rescheduleColumns(
	order: Order,
	input: Reschedule,
	actor: Actor
): { columns: Row } | Refusal {
	const changes = [
		{ kind: 'delivery', change: tripChange('delivery', { order, input, actor }) },
		{ kind: 'pickup', change: tripChange('pickup', { order, input, actor }) }
	] as const;
	const refused = changes.find(({ change }) => null !== change && 'ok' in change);
	if (undefined !== refused) {
		return refused.change as Refusal;
	}
	const [delivery, pickup] = changes.map(({ change }) => change as TripChange | null);
	const deliveryDate = delivery?.date ?? order.deliveryDate;
	const pickupDate = pickup?.date ?? order.pickupDate;
	if (deliveryDate > pickupDate) {
		return refusal('pickup_date', PICKUP_BEFORE_DELIVERY);
	}
	const columns = changes.flatMap(({ kind, change }) =>
		null === change ? [] : [tripColumns(kind, change as TripChange)]
	);
	return 0 === columns.length
		? messageRefusal('No cambiaste nada')
		: { columns: Object.assign({}, ...columns) };
}

export async function rescheduleTrips(
	db: D1Database,
	input: unknown,
	actor: Actor | null
): Promise<SaveResult<{ id: number; warning?: string }>> {
	requireRole(actor, POLICIES.reschedulesTrips);
	const parsed = rescheduleSchema.safeParse(input);
	if (!parsed.success) {
		return invalid(parsed.error);
	}
	const row = await findRow(db, parsed.data.id);
	if (null === row) {
		return NOT_FOUND;
	}
	const changed = rescheduleColumns(toOrder(row), parsed.data, actor);
	if ('ok' in changed) {
		return changed;
	}
	const { columns: changes } = changed;
	const write = { table: 'orders', entityType: 'ORDER', actor, id: row.id, current: row, changes };
	await db.batch(auditedUpdate(db, { ...write, action: 'RESCHEDULED' }));
	const moved = toOrder((await findRow(db, row.id)) ?? row);
	const warning = shortageWarning(await shortagesOfOrder(db, moved));
	return undefined === warning ? { ok: true, id: row.id } : { ok: true, id: row.id, warning };
}

export async function cancelOrder(
	db: D1Database,
	input: unknown,
	actor: Actor | null
): Promise<SaveResult<{ id: number }>> {
	requireRole(actor, POLICIES.orders);
	const parsed = cancellationSchema.safeParse(input);
	if (!parsed.success) {
		return invalid(parsed.error);
	}
	const { id, reason } = parsed.data;
	const cancellation = { id, to: 'CANCELLED', action: 'CANCELLED', reason } as const;
	return applyTransition(db, actor, {
		transition: cancellation,
		refuse: (order) => cancelRefusal(actor, order)
	});
}

const correctionSchema = transitionSchema
	.extend({
		status: z.enum(ORDER_STATUSES, 'Escoge el nuevo estado'),
		reason: z.string().trim().optional(),
		productsLeft: z.enum(['yes', 'no']).optional()
	})
	.refine(({ status, productsLeft }) => 'CANCELLED' !== status || undefined !== productsLeft, {
		path: ['productsLeft'],
		error: 'Escoge si los productos salieron de la bodega'
	});

export async function correctOrderStatus(
	db: D1Database,
	input: unknown,
	actor: Actor | null
): Promise<SaveResult<{ id: number }>> {
	requireRole(actor, POLICIES.correctsOrderStatus);
	const parsed = correctionSchema.safeParse(input);
	if (!parsed.success) {
		return invalid(parsed.error);
	}
	const { id, status, reason, productsLeft } = parsed.data;
	const cancelledFrom = 'yes' === productsLeft ? 'OUT_FOR_DELIVERY' : 'CONFIRMED';
	const correction = {
		id,
		to: status,
		action: 'STATUS_CORRECTED',
		reason: reason || undefined,
		notes: reason || undefined,
		logged: 'CANCELLED' === status ? { before: {}, after: { cancelledFrom } } : undefined
	};
	return applyTransition(db, actor, {
		transition: correction,
		refuse: (order) => (order.status === status ? 'El pedido ya tiene ese estado.' : null)
	});
}

export async function advanceOrder(
	db: D1Database,
	input: unknown,
	actor: Actor | null
): Promise<SaveResult<{ id: number }>> {
	requireRole(actor, POLICIES.anyLogin);
	const parsed = advanceSchema.safeParse(input);
	if (!parsed.success) {
		return invalid(parsed.error);
	}
	const { id, status, notes } = parsed.data;
	const advance = { id, to: status, action: 'STATUS_CHANGED', notes };
	return applyTransition(db, actor, {
		transition: advance,
		refuse: (order) => finishedRefusal(order.status) ?? transitionRefusal(order, status)
	});
}

export type Shortage = { productId: number; name: string; short: number };

type StockNeed = {
	items: { product_id: number; name: string; qty: number }[];
	deliveryDate: string;
	pickupDate: string;
};

function readColumnsStock(columns: Columns): StockNeed {
	return {
		items: orderItemsSchema.parse(JSON.parse(columns.order_items)),
		deliveryDate: columns.delivery_date,
		pickupDate: columns.pickup_date
	};
}

async function findShortages(
	db: D1Database,
	need: StockNeed,
	excludedOrderId: number | null = null
): Promise<Shortage[]> {
	const items = need.items.filter((item) => !isOtherProduct(item));
	if (0 === items.length) {
		return [];
	}
	const availability = await queryAvailability(db, {
		order_id: excludedOrderId,
		delivery_date: need.deliveryDate,
		pickup_date: need.pickupDate,
		product_ids: items.map((item) => item.product_id)
	});
	const available = new Map(availability.map((each) => [each.productId, each.available]));
	return items
		.map((item) => ({
			productId: item.product_id,
			name: item.name,
			short: item.qty - (available.get(item.product_id) ?? 0)
		}))
		.filter((shortage) => shortage.short > 0);
}

function shortagesOfOrder(db: D1Database, order: Order): Promise<Shortage[]> {
	return 'CONFIRMED' === order.status || 'PICKED' === order.status
		? findShortages(db, order, order.id)
		: Promise.resolve([]);
}

function shortageWarning(shortages: Shortage[]): string | undefined {
	return 0 === shortages.length
		? undefined
		: shortages.map((each) => `Faltan ${each.short} ${each.name} para esas fechas`).join('. ');
}

const listSchema = z.object({
	text: optional(searchTextSchema),
	from: optional(z.iso.date()),
	to: optional(z.iso.date()),
	hasIncident: optional(z.literal('1').transform(() => true)),
	...sortFields(['id', 'client', 'date', 'status', 'delivery', 'method', 'total', 'balance']),
	page: z.coerce.number().int().min(1).catch(1)
});

const STATUS_RANK_SQL = `case status ${ORDER_STATUSES.map(
	(status, rank) => `when '${status}' then ${rank}`
).join(' ')} end`;

const FOLDED_NAME_SQL = foldedSql("json_extract(client_attributes, '$.name')");

const LIST_SORTS = {
	columns: {
		id: 'id',
		client: FOLDED_NAME_SQL,
		date: 'event_date',
		status: STATUS_RANK_SQL,
		delivery: "delivery_date || ' ' || coalesce(json_extract(delivery_attributes, '$.time'), '')",
		method: "json_extract(delivery_attributes, '$.method')",
		total: 'order_total',
		balance: BALANCE_DUE_SQL
	},
	latestFirst: 'date',
	idSql: 'id'
} as const;

export type OrderFilters = z.output<typeof listSchema>;

export type OrderSummary = {
	id: number;
	clientName: string;
	eventDate: string;
	status: OrderStatus;
	hasIncident: boolean;
	deliveryMethod: DeliveryMethod;
	orderTotal: number;
	balanceDue: number;
	receivableId: number | null;
	hasNotes: boolean;
	deliveryDate: string;
	deliveryTime: string | null;
	isDeliveryTimeSet: boolean;
};

export type OrderPage = {
	orders: OrderSummary[];
	hasRecords: boolean;
	total: number;
	pageCount: number;
	filters: OrderFilters;
};

function listClauses(filters: OrderFilters): Clause[] {
	const candidates: [unknown, Clause][] = [
		[filters.from, { sql: 'delivery_date >= ?', params: [filters.from ?? ''] }],
		[filters.to, { sql: 'delivery_date <= ?', params: [filters.to ?? ''] }],
		[filters.hasIncident, { sql: 'has_incident = 1', params: [] }]
	];
	return candidates.filter(([value]) => undefined !== value).map(([, clause]) => clause);
}

function listSearch({ text }: OrderFilters) {
	const columns = {
		textSql: FOLDED_NAME_SQL,
		phoneSql: "json_extract(client_attributes, '$.phone')",
		whatsappSql: "json_extract(client_attributes, '$.whatsapp')"
	};
	return { text, clause: undefined === text ? null : searchClause(text, columns), idSql: 'id' };
}

type SummaryRow = {
	id: number;
	client_name: string;
	event_date: string;
	status: OrderStatus;
	has_incident: number;
	delivery_method: DeliveryMethod;
	order_total: number;
	balance_due: number;
	receivable_id: number | null;
	has_notes: number;
	delivery_date: string;
	delivery_time: string | null;
	delivery_driver_set: number | null;
};

function toSummary(row: SummaryRow): OrderSummary {
	return {
		id: row.id,
		clientName: row.client_name,
		eventDate: row.event_date,
		status: row.status,
		hasIncident: 1 === row.has_incident,
		deliveryMethod: row.delivery_method,
		orderTotal: row.order_total,
		balanceDue: row.balance_due,
		receivableId: row.receivable_id,
		hasNotes: 1 === row.has_notes,
		deliveryDate: row.delivery_date,
		deliveryTime: row.delivery_time,
		isDeliveryTimeSet: 1 === row.delivery_driver_set
	};
}

async function countOrders(
	db: D1Database,
	{ where, params }: { where: string; params: Clause['params'] }
): Promise<{ total: number; hasRecords: boolean }> {
	const count = await db
		.prepare(
			`select count(*) as total, exists (select 1 from orders) as has_records
			from orders where ${where}`
		)
		.bind(...params)
		.first<{ total: number; has_records: number }>();
	return { total: count?.total ?? 0, hasRecords: 1 === count?.has_records };
}

export async function listOrders(
	db: D1Database,
	input: unknown,
	actor: Actor | null
): Promise<OrderPage> {
	requireRole(actor, POLICIES.orders);
	const parsed = listSchema.parse(withThisWeek(input));
	const { where, params } = listWhere(listClauses(parsed), listSearch(parsed));
	const { total, hasRecords } = await countOrders(db, { where, params });
	const { page, pageCount, offset } = paginate(total, parsed.page, PAGE_SIZE);
	const filters = { ...parsed, page };
	const { results } = await db
		.prepare(
			`select id, json_extract(client_attributes, '$.name') as client_name, event_date, status,
			has_incident, json_extract(delivery_attributes, '$.method') as delivery_method,
			order_total, ${BALANCE_DUE_SQL} as balance_due, receivable_id,
			${hasNotesSql('ORDER')} as has_notes, delivery_date,
			json_extract(delivery_attributes, '$.time') as delivery_time,
			json_extract(delivery_attributes, '$.driver_set') as delivery_driver_set
			from orders where ${where} order by ${orderBySql(parsed, LIST_SORTS)} limit ? offset ?`
		)
		.bind(...params, PAGE_SIZE, offset)
		.all<SummaryRow>();
	return { orders: results.map(toSummary), hasRecords, total, pageCount, filters };
}

export type OrderPayment = {
	id: number;
	movementDate: string;
	concept: CashConcept;
	amount: number;
	method: PaymentMethod;
	otherMethod: string | null;
	payee: string | null;
	receiptNumber: number;
	description: string | null;
	pairedReceiptNumber: number | null;
};

export type Cancellation = {
	cancelledAt: number;
	cancelledBy: string;
	reason: string;
	cancelledFrom: OrderStatus;
};

const CANCELLED_FROM_EVENT_SQL = (alias: string) =>
	`case when ${alias}.action = 'STATUS_CORRECTED' then json_extract(${alias}.after, '$.cancelledFrom')
	else json_extract(${alias}.before, '$.status') end`;

const CANCELLED_EVENT_SQL = `(cancelled.action = 'CANCELLED'
	or (cancelled.action = 'STATUS_CORRECTED' and json_extract(cancelled.after, '$.status') = 'CANCELLED'))`;

export const CANCELLED_FROM_SQL = `(select ${CANCELLED_FROM_EVENT_SQL('cancelled')} from events cancelled
	where orders.status = 'CANCELLED' and cancelled.entity_type = 'ORDER'
	and cancelled.entity_id = orders.id and ${CANCELLED_EVENT_SQL}
	order by cancelled.id desc limit 1)`;

export type OrderDetail = Order & {
	isClientBanned: boolean;
	depositHeld: number;
	money: MoneyStatement;
	payments: OrderPayment[];
	cancellation: Cancellation | null;
	extensions: Extension[];
	modifiedAfterStagingAt: number | null;
	allows: OrderAllows;
	shortages: Shortage[];
	notes: Note[];
};

const STAGED = ['PICKED', 'OUT_FOR_DELIVERY', 'DELIVERED', 'OUT_FOR_PICKUP', 'COMPLETED'] as const;

export const MODIFIED_AFTER_STAGING_AT = `(select edit.created_at from events edit
	where orders.status in (${STAGED.map((status) => `'${status}'`).join(', ')})
	and edit.entity_type = 'ORDER' and edit.entity_id = orders.id and edit.action = 'EDITED'
	and json_extract(edit.after, '$.order_items') is not null
	and edit.id > (select max(picked.id) from events picked
		where picked.entity_type = 'ORDER' and picked.entity_id = orders.id
		and picked.action in ('STATUS_CHANGED', 'STATUS_CORRECTED') and json_extract(picked.after, '$.status') = 'PICKED')
	order by edit.id desc limit 1)`;

async function findModifiedAfterStagingAt(
	db: D1Database,
	orderIds: number[]
): Promise<Map<number, number | null>> {
	const { results } = await db
		.prepare(`select id, ${MODIFIED_AFTER_STAGING_AT} as at from orders where id ${IN_IDS_SQL}`)
		.bind(JSON.stringify(orderIds))
		.all<{ id: number; at: number | null }>();
	return new Map(results.map((row) => [row.id, row.at]));
}

export type Extension = {
	id: number;
	status: OrderStatus;
	deliveryDate: string;
	pickupDate: string;
};

async function findExtensions(
	db: D1Database,
	orderIds: number[]
): Promise<Map<number, Extension[]>> {
	const { results } = await db
		.prepare(
			`select id, status, delivery_date as deliveryDate, pickup_date as pickupDate,
			json_extract(attributes, '$.parent_order_id') as parentId from orders
			where json_extract(attributes, '$.parent_order_id') ${IN_IDS_SQL} order by id`
		)
		.bind(JSON.stringify(orderIds))
		.all<Extension & { parentId: number }>();
	const byParent = Map.groupBy(results, (row) => row.parentId);
	return new Map(
		[...byParent].map(([parentId, rows]) => [
			parentId,
			rows.map((row) => ({
				id: row.id,
				status: row.status,
				deliveryDate: row.deliveryDate,
				pickupDate: row.pickupDate
			}))
		])
	);
}

export type PaymentRow = {
	id: number;
	movement_date: string;
	concept: CashConcept;
	amount: number;
	payment_method: PaymentMethod;
	other_method: string | null;
	payee: string | null;
	receipt_number: number;
	description: string | null;
};

export function toPayment(row: PaymentRow): OrderPayment {
	return {
		id: row.id,
		movementDate: row.movement_date,
		concept: row.concept,
		amount: row.amount,
		method: row.payment_method,
		otherMethod: row.other_method,
		payee: row.payee,
		receiptNumber: row.receipt_number,
		description: row.description,
		pairedReceiptNumber: null
	};
}

function isMarkedRetained(payment: OrderPayment): boolean {
	return 'OTHER' === payment.method && RETAINED_FROM_DEPOSIT === payment.otherMethod;
}

function isRetainedPair(charge: OrderPayment, retention: OrderPayment): boolean {
	return (
		'DAMAGE_CHARGE' === charge.concept &&
		0 < charge.amount &&
		'DEPOSIT_REFUND' === retention.concept &&
		isMarkedRetained(charge) &&
		isMarkedRetained(retention)
	);
}

function isDepositRetention(charge: OrderPayment, retention: OrderPayment | undefined): boolean {
	return (
		undefined !== retention &&
		isRetainedPair(charge, retention) &&
		isRetentionPair(charge, retention)
	);
}

function pairRetentions(payments: OrderPayment[]): OrderPayment[] {
	const byId = new Map(payments.map((payment) => [payment.id, payment]));
	const paired = new Map<number, number>();
	for (const charge of payments) {
		const retention = byId.get(charge.id - 1);
		if (isDepositRetention(charge, retention)) {
			paired.set(charge.id, retention!.receiptNumber);
			paired.set(retention!.id, charge.receiptNumber);
		}
	}
	return payments.map((payment) => ({
		...payment,
		pairedReceiptNumber: paired.get(payment.id) ?? null
	}));
}

async function findPayments(
	db: D1Database,
	orderIds: number[]
): Promise<Map<number, OrderPayment[]>> {
	const { results } = await db
		.prepare(
			`select id, movement_date, concept, amount, payment_method,
			json_extract(attributes, '$.other_method') as other_method, payee, receipt_number,
			json_extract(attributes, '$.description') as description, entity_id as order_id
			from cash_movements where entity_type = 'ORDER' and entity_id ${IN_IDS_SQL}
			order by movement_date, id`
		)
		.bind(JSON.stringify(orderIds))
		.all<PaymentRow & { order_id: number }>();
	const byOrder = Map.groupBy(results, (row) => row.order_id);
	return new Map(
		[...byOrder].map(([orderId, rows]) => [orderId, pairRetentions(rows.map(toPayment))])
	);
}

async function findCancellations(
	db: D1Database,
	orderIds: number[]
): Promise<Map<number, Cancellation>> {
	const { results } = await db
		.prepare(
			`select cancelled.created_at as cancelledAt, cancelled.actor_username as cancelledBy,
			cancelled.reason, ${CANCELLED_FROM_EVENT_SQL('cancelled')} as cancelledFrom,
			orders.id as orderId
			from orders join events cancelled on cancelled.id = (select max(id) from events
				where entity_type = 'ORDER' and entity_id = orders.id
					and (action = 'CANCELLED'
					or (action = 'STATUS_CORRECTED' and json_extract(after, '$.status') = 'CANCELLED')))
			where orders.id ${IN_IDS_SQL} and 'CANCELLED' = orders.status`
		)
		.bind(JSON.stringify(orderIds))
		.all<Cancellation & { orderId: number }>();
	return new Map(results.map(({ orderId, ...cancellation }) => [orderId, cancellation]));
}

type DetailMoney = Pick<OrderDetail, 'depositHeld' | 'money'>;

async function findDetailMoney(
	db: D1Database,
	orderIds: number[]
): Promise<Map<number, DetailMoney>> {
	const figures = await readMoneyFiguresOf(db, orderIds);
	return new Map(
		[...figures].map(([orderId, each]) => [
			orderId,
			{ depositHeld: each.depositHeld, money: buildMoneyStatement(each) }
		])
	);
}

const orderIdSchema = z.coerce.number().int().positive();

export async function getOrderDetail(
	db: D1Database,
	id: unknown,
	actor: Actor | null
): Promise<OrderDetail | null> {
	requireRole(actor, POLICIES.anyLogin);
	const parsedId = orderIdSchema.safeParse(id);
	if (!parsedId.success) {
		return null;
	}
	return (await getOrderDetails(db, [parsedId.data], actor)).get(parsedId.data) ?? null;
}

export async function getOrderDetails(
	db: D1Database,
	orderIds: unknown,
	actor: Actor | null
): Promise<Map<number, OrderDetail>> {
	requireRole(actor, POLICIES.anyLogin);
	const parsedIds = z.array(orderIdSchema).safeParse(orderIds);
	if (!parsedIds.success) {
		return new Map();
	}
	const ids = parsedIds.data;
	const [details, notes] = await Promise.all([
		readPrintedDetails(db, ids, actor),
		readNotesOf(db, { subject: 'ORDER', ids }, actor)
	]);
	const banned = await findBannedClients(db, [
		...new Set([...details.values()].map((detail) => detail.clientId))
	]);
	const entries = await Promise.all(
		[...details].map(async ([id, detail]) => {
			const shortages = await shortagesOfOrder(db, detail);
			const isClientBanned = banned.has(detail.clientId);
			return [id, { ...detail, isClientBanned, shortages, notes: notes.get(id) ?? [] }] as const;
		})
	);
	return new Map(entries);
}

type PrintedDetail = Omit<OrderDetail, 'notes' | 'shortages' | 'isClientBanned'>;

async function readPrintedDetail(
	db: D1Database,
	orderId: number,
	actor: Actor
): Promise<PrintedDetail | null> {
	return (await readPrintedDetails(db, [orderId], actor)).get(orderId) ?? null;
}

async function findRows(db: D1Database, orderIds: number[]): Promise<OrderRow[]> {
	const { results } = await db
		.prepare(`${SELECT_ORDER} where id ${IN_IDS_SQL}`)
		.bind(JSON.stringify(orderIds))
		.all<OrderRow>();
	return results;
}

type DetailParts = {
	payments: Map<number, OrderPayment[]>;
	cancellations: Map<number, Cancellation>;
	money: Map<number, DetailMoney>;
	extensions: Map<number, Extension[]>;
	modifiedAfterStagingAt: Map<number, number | null>;
};

async function readPrintedDetails(
	db: D1Database,
	orderIds: number[],
	actor: Actor
): Promise<Map<number, PrintedDetail>> {
	const [rows, payments, cancellations, money, extensions, modifiedAfterStagingAt] =
		await Promise.all([
			findRows(db, orderIds),
			findPayments(db, orderIds),
			findCancellations(db, orderIds),
			findDetailMoney(db, orderIds),
			findExtensions(db, orderIds),
			findModifiedAfterStagingAt(db, orderIds)
		]);
	const parts = { payments, cancellations, money, extensions, modifiedAfterStagingAt };
	return new Map(
		rows.flatMap((row) => {
			const detail = toPrintedDetail(row, parts, actor);
			return null === detail ? [] : [[row.id, detail] as const];
		})
	);
}

function toPrintedDetail(row: OrderRow, parts: DetailParts, actor: Actor): PrintedDetail | null {
	const money = parts.money.get(row.id);
	if (undefined === money) {
		return null;
	}
	const order = toOrder(row);
	const linked = {
		payments: parts.payments.get(row.id) ?? [],
		cancellation: parts.cancellations.get(row.id) ?? null,
		extensions: parts.extensions.get(row.id) ?? [],
		modifiedAfterStagingAt: parts.modifiedAfterStagingAt.get(row.id) ?? null
	};
	const detail = { ...order, ...money, ...linked };
	return { ...detail, allows: allowsFor(actor, detail) };
}

export async function getPublicToken(
	db: D1Database,
	id: number,
	actor: Actor | null
): Promise<string | null> {
	requireRole(actor, POLICIES.orders);
	return orders.readPublicToken(db, id);
}

type PrintedTrip<Trip extends DeliveryAttributes | PickupAttributes> = Pick<
	Trip,
	'method' | 'time' | 'address_1' | 'address_2'
>;

export type OrderPrintout = {
	order: Omit<PrintedDetail, 'delivery' | 'pickup'> & {
		delivery: PrintedTrip<DeliveryAttributes>;
		pickup: PrintedTrip<PickupAttributes>;
	};
	company: CompanySettings;
};

function toPrintedTrip<Trip extends DeliveryAttributes | PickupAttributes>(
	trip: Trip
): PrintedTrip<Trip> {
	return {
		method: trip.method,
		time: trip.time,
		address_1: trip.address_1,
		address_2: trip.address_2
	};
}

export async function getOrderPrintout(
	db: D1Database,
	id: unknown,
	actor: Actor | null
): Promise<OrderPrintout | null> {
	requireRole(actor, POLICIES.anyLogin);
	const parsedId = orderIdSchema.safeParse(id);
	if (!parsedId.success) {
		return null;
	}
	const [order, company] = await Promise.all([
		readPrintedDetail(db, parsedId.data, actor),
		readSettings(db, COMPANY_SETTINGS)
	]);
	if (null === order) {
		return null;
	}
	const delivery = toPrintedTrip(order.delivery);
	const pickup = toPrintedTrip(order.pickup);
	return { order: { ...order, delivery, pickup }, company };
}

export type DespachosAllows = {
	status: string | null;
	reschedule: string | null;
	payment: string | null;
	incident: string | null;
};

export function getDespachosAllows(order: OrderDetail, actor: Actor): DespachosAllows {
	return {
		status: finishedRefusal(order.status),
		reschedule: refusedFor(
			actor,
			POLICIES.reschedulesTrips,
			rescheduleStateRefusal(order.status, actor.roles)
		),
		payment: paymentRefusal(actor, order),
		incident: incidentRefusal(order)
	};
}

export type OrderFormOptions = {
	products: CatalogProduct[];
	transporters: Transporter[];
	company: { name: string; address: string };
	canSpecifyExactTime: boolean;
	vacationSeasons: VacationSeason[];
	canBookVacationSeason: boolean;
};

export async function getOrderFormOptions(
	db: D1Database,
	actor: Actor | null
): Promise<OrderFormOptions> {
	requireRole(actor, POLICIES.orders);
	const [products, transporters, settings] = await Promise.all([
		listCatalogProducts(db, actor),
		listTransporters(db, actor),
		readSettings(db, ['COMPANY_NAME', 'COMPANY_ADDRESS', 'ORDERS_VACATION_SEASONS'])
	]);
	const company = { name: settings.COMPANY_NAME, address: settings.COMPANY_ADDRESS };
	const canSpecifyExactTime = holdsAnyRole(actor.roles, POLICIES.reschedulesTrips);
	const canBookVacationSeason = holdsAnyRole(actor.roles, POLICIES.bookVacationSeason);
	const vacationSeasons = settings.ORDERS_VACATION_SEASONS;
	return {
		products,
		transporters,
		company,
		canSpecifyExactTime,
		vacationSeasons,
		canBookVacationSeason
	};
}

export type TimelineEntry = {
	id: number;
	action:
		| 'CREATED'
		| 'EDITED'
		| 'RESCHEDULED'
		| 'STATUS_CHANGED'
		| 'STATUS_CORRECTED'
		| 'CANCELLED'
		| 'RECEIVABLE_LINKED'
		| 'RECEIVABLE_UNLINKED'
		| 'DEPOSIT_RECEIVED';
	status: OrderStatus | null;
	fromStatus: OrderStatus | null;
	receivableId: number | null;
	reason: string | null;
	depositReceiver: string | null;
	actorUsername: string;
	createdAt: number;
};

export async function getOrderTimeline(
	db: D1Database,
	id: unknown,
	actor: Actor | null
): Promise<TimelineEntry[] | null> {
	requireRole(actor, POLICIES.anyLogin);
	const timeline = await orders.readTimeline<TimelineEntry>(db, id);
	if (null === timeline || canSeeOrderEdits(actor)) {
		return timeline;
	}
	return filterTimelineForActor(await relabelScheduleEdits(db, id, timeline), actor);
}

async function relabelScheduleEdits(
	db: D1Database,
	orderId: unknown,
	timeline: TimelineEntry[]
): Promise<TimelineEntry[]> {
	const edits = await orders.readEdits(db, orderIdSchema.parse(orderId));
	return timeline.map((entry) => {
		const edit = 'EDITED' === entry.action ? edits.get(entry.id) : undefined;
		const changesSchedule =
			undefined !== edit && 0 < describeOrderScheduleChanges(edit.before, edit.after).length;
		return changesSchedule ? { ...entry, action: 'RESCHEDULED' as const } : entry;
	});
}

const changeInputSchema = z.object({ order: orderIdSchema, event: orderIdSchema });

export async function getOrderChange(
	db: D1Database,
	input: unknown,
	actor: Actor | null
): Promise<OrderChange[] | null> {
	requireRole(actor, POLICIES.anyLogin);
	const parsed = changeInputSchema.safeParse(input);
	if (!parsed.success) {
		return null;
	}
	const key = { documentId: parsed.data.order, eventId: parsed.data.event };
	const edit = await orders.readEdit(db, key);
	if (null === edit) {
		return null;
	}
	if (canSeeOrderEdits(actor)) {
		return describeOrderEdit(edit.before, edit.after);
	}
	const changes = describeOrderScheduleChanges(edit.before, edit.after);
	return 0 === changes.length ? null : changes;
}
