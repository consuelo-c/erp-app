import { z } from 'zod';
import { addDays, getTodaysDate } from '#lib/datetime.ts';
import { POLICIES } from '#lib/roles.ts';
import { requireRole, type Actor } from '../actor';
import {
	deliveryAttributesSchema,
	MODIFIED_AFTER_STAGING_AT,
	ORDER_STATUSES,
	pickupAttributesSchema,
	type Carrier,
	type DeliveryAttributes,
	type DeliveryMethod,
	type OrderStatus,
	type PickupAttributes,
	type ReturnMethod
} from './orders';
import { buildMoneyStatement, readMoneyFiguresOf, type MoneyFigures } from './order-money';
import { hasNotesSql } from './notes';
import { clientAttributesSchema } from './priced-documents';

const ACTIVE = ORDER_STATUSES.filter((status) => 'CANCELLED' !== status);

const PENDING = {
	delivery: ['CONFIRMED', 'PICKED', 'OUT_FOR_DELIVERY'],
	pickup: ['DELIVERED', 'OUT_FOR_PICKUP']
} as const satisfies Record<Direction, readonly OrderStatus[]>;

const MAX_LATE_DAYS = 4;

type TripFields = {
	time: string | null;
	driverSet: boolean;
	address1: string;
	address2: string | null;
	carrier: Carrier | null;
};

export type DispatchRow = TripFields & {
	id: number;
	status: OrderStatus;
	hasIncident: boolean;
	modifiedAfterStaging: boolean;
	hasNotes: boolean;
	clientName: string;
	clientPhone: string | null;
	clientWhatsapp: string | null;
	date: string;
	isLate: boolean;
	extensionIds: number[];
	receivableId: number | null;
	toCollect: number;
	depositToReturn: number;
	depositPending: number;
} & (
		| { direction: 'delivery'; method: DeliveryMethod }
		| { direction: 'pickup'; method: ReturnMethod }
	);

export type DispatchDay = { today: string; date: string; rows: DispatchRow[] };

type Direction = DispatchRow['direction'];

type Row = {
	id: number;
	status: OrderStatus;
	has_incident: number;
	modified_after_staging: number;
	has_notes: number;
	client_attributes: string;
	direction: Direction;
	date: string;
	trip: string;
	extension_ids: string;
};

function toTripFields(trip: DeliveryAttributes | PickupAttributes): TripFields {
	return {
		time: trip.time,
		driverSet: true === trip.driver_set,
		address1: trip.address_1,
		address2: trip.address_2,
		carrier: trip.carrier
	};
}

function toDispatchRow(row: Row, date: string, figures: MoneyFigures): DispatchRow {
	const money = buildMoneyStatement(figures);
	const client = clientAttributesSchema.parse(JSON.parse(row.client_attributes));
	const order = {
		id: row.id,
		status: row.status,
		hasIncident: 1 === row.has_incident,
		modifiedAfterStaging: 1 === row.modified_after_staging,
		hasNotes: 1 === row.has_notes,
		clientName: client.name,
		clientPhone: client.phone,
		clientWhatsapp: client.whatsapp,
		date: row.date,
		isLate: row.date < date,
		extensionIds: z.array(z.number()).parse(JSON.parse(row.extension_ids)),
		receivableId: figures.receivableId,
		toCollect: money.toCollect,
		depositToReturn: money.depositToReturn,
		depositPending: money.concepts.SECURITY_DEPOSIT.pending
	};
	if ('delivery' === row.direction) {
		const trip = deliveryAttributesSchema.parse(JSON.parse(row.trip));
		return { ...order, ...toTripFields(trip), direction: row.direction, method: trip.method };
	}
	const trip = pickupAttributesSchema.parse(JSON.parse(row.trip));
	return { ...order, ...toTripFields(trip), direction: row.direction, method: trip.method };
}

const EXTENSION_IDS = `(select json_group_array(extension.id) from orders extension
	where json_extract(extension.attributes, '$.parent_order_id') = orders.id)`;
const NOT_EXTENSION = `json_extract(attributes, '$.parent_order_id') is null`;

const marks = (values: readonly string[]) => values.map(() => '?').join(', ');

type Window = { statuses: readonly OrderStatus[]; from: string; to: string };

function selectTrips(direction: Direction, windows: Window[]) {
	const where = windows
		.map(
			(window) => `(status in (${marks(window.statuses)}) and ${direction}_date between ? and ?)`
		)
		.join(' or ');
	const sql = `select id, status, has_incident,
		${MODIFIED_AFTER_STAGING_AT} is not null as modified_after_staging,
		${hasNotesSql('ORDER')} as has_notes,
		client_attributes, '${direction}' as direction,
		${direction}_date as date, ${direction}_attributes as trip,
		json_extract(${direction}_attributes, '$.time') as time,
		${'pickup' === direction ? EXTENSION_IDS : "'[]'"} as extension_ids
		from orders
		where ${'pickup' === direction ? 'true' : NOT_EXTENSION} and (${where})`;
	return { sql, params: windows.flatMap((window) => [...window.statuses, window.from, window.to]) };
}

function windowsOf(direction: Direction, date: string, today: string): Window[] {
	const day = { statuses: ACTIVE, from: date, to: date };
	if (date !== today) {
		return [day];
	}
	const late = {
		statuses: PENDING[direction],
		from: addDays(today, -MAX_LATE_DAYS),
		to: addDays(today, -1)
	};
	return [day, late];
}

export async function getDispatchDay(
	db: D1Database,
	date: unknown,
	actor: Actor | null
): Promise<DispatchDay> {
	requireRole(actor, POLICIES.anyLogin);
	const today = getTodaysDate();
	const day = z.iso.date().catch(today).parse(date);
	const delivery = selectTrips('delivery', windowsOf('delivery', day, today));
	const pickup = selectTrips('pickup', windowsOf('pickup', day, today));
	const { results } = await db
		.prepare(
			`select * from (${delivery.sql} union all ${pickup.sql})
			order by date, time is null, time, id, direction`
		)
		.bind(...delivery.params, ...pickup.params)
		.all<Row>();
	const figures = await readMoneyFiguresOf(db, [...new Set(results.map((row) => row.id))]);
	return {
		today,
		date: day,
		rows: results.map((row) => toDispatchRow(row, day, figures.get(row.id) as MoneyFigures))
	};
}
