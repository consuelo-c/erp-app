import type { DeliveryMethod, ReturnMethod } from '#lib/server/services/orders.ts';

export const QUOTE_STATES = ['VALID', 'EXPIRED', 'CONVERTED', 'CANCELLED'] as const;

export type QuoteState = (typeof QUOTE_STATES)[number];

export type QuoteValidity = {
	orderId: number | null;
	cancelledAt: number | null;
	validUntil: string;
};

export function getQuoteState(quote: QuoteValidity, today: string): QuoteState {
	if (null !== quote.orderId) {
		return 'CONVERTED';
	}
	if (null !== quote.cancelledAt) {
		return 'CANCELLED';
	}
	return quote.validUntil >= today ? 'VALID' : 'EXPIRED';
}

export function describeConversionGaps(quote: {
	eventDate: string | null;
	transportCost: number | null;
}): {
	headline: string;
	detail: string;
} {
	const isTransportPending = null === quote.transportCost;
	const filled = isTransportPending
		? 'el descuento y las notas.'
		: 'el descuento, el transporte y las notas.';
	const copied = `Se copiaron el cliente, las líneas con sus precios, los días, ${filled}`;
	const extra = isTransportPending ? ' Y EL TRANSPORTE' : '';
	const extraText = isTransportPending ? ' y el transporte' : '';
	if (null === quote.eventDate) {
		return {
			headline: `FALTAN LAS FECHAS${extra}`,
			detail: `${copied} Faltan las fechas${extraText}.`
		};
	}
	return {
		headline: `FALTAN LAS HORAS${extra}`,
		detail: `${copied} La entrega y la recogida salen de la fecha del evento; faltan las horas${extraText}.`
	};
}

export function describeRemovedProducts(names: string[]): string | null {
	if (0 === names.length) {
		return null;
	}
	const sorted = names.toSorted((first, second) => first.localeCompare(second, 'es'));
	if (1 === sorted.length) {
		return `Se quitó un producto inactivo: ${sorted[0]}.`;
	}
	return `Se quitaron ${sorted.length} productos inactivos: ${sorted.join(', ')}.`;
}

export const TRANSPORTED_BY = ['COMPANY', 'CLIENT'] as const;

export type TransportedBy = (typeof TRANSPORTED_BY)[number];

export type OrderMethods = { deliveryMethod: DeliveryMethod; returnMethod: ReturnMethod };

export function toOrderMethods(transportedBy: TransportedBy): OrderMethods {
	return 'CLIENT' === transportedBy
		? { deliveryMethod: 'CLIENT_PICKUP', returnMethod: 'CLIENT_RETURN' }
		: { deliveryMethod: 'COMPANY_DELIVERY', returnMethod: 'COMPANY_PICKUP' };
}

export function transportedByOf(deliveryMethod: DeliveryMethod): TransportedBy {
	return 'CLIENT_PICKUP' === deliveryMethod ? 'CLIENT' : 'COMPANY';
}
