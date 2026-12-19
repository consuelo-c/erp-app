import { formatCivilDate } from '#lib/datetime.ts';
import { readTripTime, type TripTime } from '#lib/franja.ts';
import { formatInteger, formatPesos } from '#lib/format.ts';
import {
	DELIVERY_METHOD_LABELS,
	RETURN_METHOD_LABELS,
	TRANSPORTED_BY_LABELS
} from '#lib/labels.ts';
import { formatPhone } from '#lib/phone.ts';
import { formatWhatsapp } from '#lib/whatsapp.ts';
import type {
	Carrier,
	DeliveryAttributes,
	EditedFields,
	PickupAttributes
} from './services/orders';
import type { ClientAttributes, DiscountAttributes, OrderItem } from './services/priced-documents';
import type { TransportedBy } from '#lib/quotes.ts';
import type { QuoteAttributes, QuoteEditedFields } from './services/quotes';

export type OrderChange = { label: string; change: string };

type Fields<T> = { [K in keyof T]-?: { label: string; format: (value: T[K]) => string } };

function orBlank<T>(format: (value: T) => string) {
	return (value: T | null | undefined) =>
		null === value || undefined === value ? '—' : format(value);
}

const text = orBlank((value: string) => value);
const date = orBlank(formatCivilDate);
const pesos = orBlank(formatPesos);
const carrier = orBlank((value: Carrier) => value.name);

const CLIENT_FIELDS: Fields<ClientAttributes> = {
	name: { label: 'Cliente', format: text },
	phone: { label: 'Teléfono', format: orBlank(formatPhone) },
	whatsapp: { label: 'Usuario de WhatsApp', format: orBlank(formatWhatsapp) }
};

type Schedule = Pick<EditedFields, 'event_date' | 'delivery_date' | 'pickup_date' | 'rental_days'>;

const SCHEDULE_FIELDS: Fields<Schedule> = {
	event_date: { label: 'Fecha del evento', format: date },
	delivery_date: { label: 'Fecha de entrega', format: date },
	pickup_date: { label: 'Fecha de recogida', format: date },
	rental_days: { label: 'Días cobrados', format: orBlank(formatInteger) }
};

type EditedTrip<Trip> = Omit<Trip, 'driver_set' | 'time'> & { notes?: string | null };

type TripAttributes = TripTime & { time: string | null };

function tripTimeChanges(label: string, before?: TripAttributes, after?: TripAttributes) {
	if (undefined === before || undefined === after) {
		return [];
	}
	const [old, current] = [readTripTime(before).text, readTripTime(after).text];
	return old === current ? [] : [{ label, change: `${old} → ${current}` }];
}

const DELIVERY_FIELDS: Fields<EditedTrip<DeliveryAttributes>> = {
	method: { label: 'Método de entrega', format: (method) => DELIVERY_METHOD_LABELS[method] },
	address_1: { label: 'Dirección de entrega', format: text },
	address_2: { label: 'Dirección de entrega, segunda línea', format: text },
	carrier: { label: 'Transportador de la entrega', format: carrier },
	notes: { label: 'Notas de la entrega', format: text }
};

const PICKUP_FIELDS: Fields<EditedTrip<PickupAttributes>> = {
	method: { label: 'Método de retorno', format: (method) => RETURN_METHOD_LABELS[method] },
	address_1: { label: 'Dirección de recogida', format: text },
	address_2: { label: 'Dirección de recogida, segunda línea', format: text },
	carrier: { label: 'Transportador del retorno', format: carrier },
	notes: { label: 'Notas de la recogida', format: text }
};

type Money = Pick<EditedFields, 'discount' | 'transport_cost' | 'deposit_amount'>;

const MONEY_FIELDS: Fields<Money> = {
	discount: { label: 'Descuento', format: pesos },
	transport_cost: { label: 'Transporte', format: pesos },
	deposit_amount: { label: 'Depósito de garantía', format: pesos }
};

type EditedAttributes = NonNullable<EditedFields['attributes']>;

const ATTRIBUTE_FIELDS: Fields<Omit<EditedAttributes, 'discount' | 'discount_percent'>> = {
	parent_order_id: { label: 'Pedido original', format: orBlank((id: number) => `#${id}`) },
	observations: { label: 'Observaciones para el cliente', format: text },
	notes: { label: 'Notas', format: text }
};

function discountTerm(attributes: DiscountAttributes): string {
	if (undefined !== attributes.discount_percent) {
		return `${attributes.discount_percent} %`;
	}
	return pesos(attributes.discount);
}

function discountChanges(before?: DiscountAttributes, after?: DiscountAttributes): OrderChange[] {
	if (undefined === before || undefined === after) {
		return [];
	}
	const [old, current] = [discountTerm(before), discountTerm(after)];
	return old === current ? [] : [{ label: 'Descuento', change: `${old} → ${current}` }];
}

function changesOf<T extends object>(fields: Fields<T>, before: T, after: T): OrderChange[] {
	return (Object.keys(fields) as (keyof T)[])
		.filter((key) => JSON.stringify(before[key]) !== JSON.stringify(after[key]))
		.map((key) => {
			const { label, format } = fields[key];
			return { label, change: `${format(before[key])} → ${format(after[key])}` };
		});
}

function columnChanges<T extends object>(fields: Fields<T>, before?: T, after?: T): OrderChange[] {
	return undefined === before || undefined === after ? [] : changesOf(fields, before, after);
}

function quantityAndPrice(line: OrderItem): string {
	return `${formatInteger(line.qty)} × ${formatPesos(line.unit_price)}`;
}

function lineChange(old: OrderItem | undefined, line: OrderItem): OrderChange[] {
	if (undefined === old) {
		return [{ label: line.name, change: `Agregada: ${quantityAndPrice(line)}` }];
	}
	const parts = [];
	if (old.name !== line.name) {
		parts.push(`Nombre ${old.name} → ${line.name}`);
	}
	if (old.qty !== line.qty) {
		parts.push(`Cantidad ${formatInteger(old.qty)} → ${formatInteger(line.qty)}`);
	}
	if (old.unit_price !== line.unit_price) {
		parts.push(`Precio ${formatPesos(old.unit_price)} → ${formatPesos(line.unit_price)}`);
	}
	return 0 === parts.length ? [] : [{ label: line.name, change: parts.join(' · ') }];
}

function lineChanges(before: OrderItem[] = [], after: OrderItem[] = []): OrderChange[] {
	const old = new Map(before.map((line) => [line.product_id, line]));
	const kept = new Set(after.map((line) => line.product_id));
	const removed = before
		.filter((line) => !kept.has(line.product_id))
		.map((line) => ({ label: line.name, change: `Quitada: ${quantityAndPrice(line)}` }));
	return [...after.flatMap((line) => lineChange(old.get(line.product_id), line)), ...removed];
}

export function describeOrderEdit(before: EditedFields, after: EditedFields): OrderChange[] {
	return [
		...columnChanges(CLIENT_FIELDS, before.client_attributes, after.client_attributes),
		...changesOf(SCHEDULE_FIELDS, before, after),
		...columnChanges(DELIVERY_FIELDS, before.delivery_attributes, after.delivery_attributes),
		...tripTimeChanges('Hora de entrega', before.delivery_attributes, after.delivery_attributes),
		...columnChanges(PICKUP_FIELDS, before.pickup_attributes, after.pickup_attributes),
		...tripTimeChanges('Hora de recogida', before.pickup_attributes, after.pickup_attributes),
		...lineChanges(before.order_items, after.order_items),
		...changesOf(MONEY_FIELDS, before, after),
		...discountChanges(before.attributes, after.attributes),
		...columnChanges(ATTRIBUTE_FIELDS, before.attributes, after.attributes)
	];
}

const SCHEDULE_DATE_FIELDS: Fields<Pick<EditedFields, 'delivery_date' | 'pickup_date'>> = {
	delivery_date: SCHEDULE_FIELDS.delivery_date,
	pickup_date: SCHEDULE_FIELDS.pickup_date
};

export function describeOrderScheduleChanges(
	before: EditedFields,
	after: EditedFields
): OrderChange[] {
	return [
		...changesOf(SCHEDULE_DATE_FIELDS, before, after),
		...tripTimeChanges('Hora de entrega', before.delivery_attributes, after.delivery_attributes),
		...tripTimeChanges('Hora de recogida', before.pickup_attributes, after.pickup_attributes)
	];
}

type QuoteSchedule = Pick<QuoteEditedFields, 'event_date' | 'valid_until' | 'rental_days'>;

const QUOTE_SCHEDULE_FIELDS: Fields<QuoteSchedule> = {
	event_date: {
		label: 'Fecha del evento',
		format: (value) =>
			null === value || undefined === value ? 'Sin fecha' : formatCivilDate(value)
	},
	valid_until: { label: 'Válida hasta', format: date },
	rental_days: { label: 'Días cobrados', format: orBlank(formatInteger) }
};

type QuoteMoney = Pick<QuoteEditedFields, 'discount' | 'transport_cost'>;

const QUOTE_MONEY_FIELDS: Fields<QuoteMoney> = {
	discount: { label: 'Descuento', format: pesos },
	transport_cost: {
		label: 'Transporte',
		format: (value) => (null === value || undefined === value ? 'Por acordar' : formatPesos(value))
	}
};

const QUOTE_PLACE_FIELDS: Fields<Pick<QuoteAttributes, 'address_1' | 'address_2'>> = {
	address_1: { label: 'Lugar del evento', format: text },
	address_2: { label: 'Lugar del evento, segunda línea', format: text }
};

const QUOTE_TRANSPORT_FIELDS: Fields<Pick<QuoteEditedFields, 'transported_by'>> = {
	transported_by: {
		label: 'Quién transporta',
		format: orBlank((value: TransportedBy) => TRANSPORTED_BY_LABELS[value])
	}
};

const QUOTE_OBSERVATIONS_FIELDS: Fields<Pick<QuoteAttributes, 'observations'>> = {
	observations: { label: 'Observaciones para el cliente', format: text }
};

function withAttributeTerms(fields: QuoteEditedFields): QuoteEditedFields {
	const { attributes } = fields;
	return {
		...fields,
		valid_until: fields.valid_until ?? attributes?.valid_until,
		transported_by: fields.transported_by ?? attributes?.transported_by
	};
}

export function describeQuoteEdit(
	recordedBefore: QuoteEditedFields,
	recordedAfter: QuoteEditedFields
): OrderChange[] {
	const before = withAttributeTerms(recordedBefore);
	const after = withAttributeTerms(recordedAfter);
	return [
		...columnChanges(CLIENT_FIELDS, before.client_attributes, after.client_attributes),
		...changesOf(QUOTE_SCHEDULE_FIELDS, before, after),
		...columnChanges(QUOTE_PLACE_FIELDS, before.attributes, after.attributes),
		...changesOf(QUOTE_TRANSPORT_FIELDS, before, after),
		...lineChanges(before.quote_items, after.quote_items),
		...changesOf(QUOTE_MONEY_FIELDS, before, after),
		...discountChanges(before.attributes, after.attributes),
		...columnChanges(QUOTE_OBSERVATIONS_FIELDS, before.attributes, after.attributes)
	];
}
