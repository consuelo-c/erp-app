import { formatPesos } from '$lib/format';
import { parsePesos, parseQuantity } from '$lib/payroll';
import { formatPhone } from '$lib/phone';
import { formatWhatsapp } from '$lib/whatsapp';
import {
	calculateOrderTotals,
	isOtherProduct,
	roundedDiscountPercent,
	type OrderTotals
} from '$lib/orders';
import type { ClientCandidate, ContactMatch } from '$lib/server/services/contacts';
import type { ClientAttributes, OrderItem } from '$lib/server/services/priced-documents';

// The state the order and quote forms share: the client, the lines, the totals and what gets
// posted. Plain, no runes: each form wraps a draft in `$state` and keeps its own `$derived`.

/** A line as the form holds it: quantity and price stay text, as typed, until saved. */
export type FormLine = {
	productId: number;
	name: string;
	listPrice: number;
	qty: string;
	unitPrice: string;
};

/** A saved line as the form holds it: its frozen name and prices, its quantity. */
export function toFormLine(item: OrderItem): FormLine {
	return {
		productId: item.product_id,
		name: item.name,
		listPrice: item.list_price,
		qty: String(item.qty),
		unitPrice: formatPesos(item.unit_price)
	};
}

/**
 * «Otro producto» picked: a new line to name and price by hand, with an id below the lowest on the
 * document, so a saved one keeps its own.
 */
export function addOtherProduct(lines: FormLine[]): FormLine[] {
	const lowest = Math.min(0, ...lines.map((line) => line.productId));
	return [...lines, { productId: lowest - 1, name: '', listPrice: 0, qty: '1', unitPrice: '' }];
}

/** «Cliente»: a contact's id, «Cliente nuevo», or none picked yet. */
export type ClientChoice = number | 'new' | null;

/** A priced document as a form holds it: numbers and pesos as typed text. */
export type PricedDraft = {
	choice: ClientChoice;
	picked: ClientCandidate | null;
	clientName: string;
	phone: string;
	whatsapp: string;
	lines: FormLine[];
	rentalDays: string;
	/** «Descuento», a whole percentage of the items' total, as typed. */
	discountPercent: string;
	/** A legacy discount's pesos, under its rounded percentage: saving recalculates them. */
	discountNote: string;
	transport: string;
	/** «Observaciones para el cliente»: on the client's page and the printouts. */
	observations: string;
	/** «Cambió al escoger a …» under the phone, the username and the address; typing clears each. */
	phoneNote: string;
	whatsappNote: string;
	addressNote: string;
	/** «Cliente nuevo»'s similar contacts, under its name and its phone; a pick drops them. */
	nameMatches: ContactMatch[];
	phoneMatches: ContactMatch[];
};

/** A new document: no client, no lines, billed for one day. */
export function emptyDraft(): PricedDraft {
	return {
		choice: null,
		picked: null,
		clientName: '',
		phone: '',
		whatsapp: '',
		lines: [],
		rentalDays: '1',
		discountPercent: '',
		discountNote: '',
		transport: '',
		observations: '',
		phoneNote: '',
		whatsappNote: '',
		addressNote: '',
		nameMatches: [],
		phoneMatches: []
	};
}

/** What every priced document has, saved: an order, a quote, or a copy's draft. */
export type SavedPricedDocument = {
	clientId: number;
	client: ClientAttributes;
	items: OrderItem[];
	rentalDays: number;
	/** In pesos. */
	discount: number;
	/** Null on a legacy discount, saved in pesos before percentages. */
	discountPercent: number | null;
	/** A quote's null is «Por acordar». */
	transportCost: number | null;
	observations: string | null;
};

// No discount is blank. A legacy one starts at its rounded share of the items' total, noted with
// its pesos, which the save recalculates from that percentage.
function discountFields(
	saved: Pick<SavedPricedDocument, 'items' | 'discount' | 'discountPercent'>
): Pick<PricedDraft, 'discountPercent' | 'discountNote'> {
	if (null !== saved.discountPercent || 0 === saved.discount) {
		const percent = saved.discountPercent ?? 0;
		return { discountPercent: 0 === percent ? '' : String(percent), discountNote: '' };
	}
	const itemsTotal = saved.items.reduce((sum, item) => sum + item.line_total, 0);
	return {
		discountPercent: String(roundedDiscountPercent(saved.discount, itemsTotal)),
		discountNote: `Era de ${formatPesos(saved.discount)}: al guardar se recalcula con el porcentaje.`
	};
}

/**
 * A saved document's draft: its client as its snapshot (the contact may have changed since), its
 * lines and terms; no discount and «Por acordar» are blank, a $0 transport is $0.
 */
export function draftFrom(saved: SavedPricedDocument, isClientBanned: boolean): PricedDraft {
	const { name: fullName, phone, whatsapp } = saved.client;
	const client = { id: saved.clientId, fullName, phone, whatsapp, isBanned: isClientBanned };
	return {
		...emptyDraft(),
		choice: saved.clientId,
		picked: { ...client, address1: null, address2: null },
		clientName: fullName,
		phone: formatPhone(phone),
		whatsapp: whatsappOf(whatsapp),
		lines: saved.items.map(toFormLine),
		rentalDays: String(saved.rentalDays),
		...discountFields(saved),
		transport: null === saved.transportCost ? '' : formatPesos(saved.transportCost),
		observations: saved.observations ?? ''
	};
}

/** The draft's totals as typed: a blank quantity, day count or transport counts as 0. */
export function draftTotals(draft: PricedDraft): OrderTotals {
	return calculateOrderTotals({
		lines: draft.lines.map((line) => ({
			product_id: line.productId,
			qty: parseQuantity(line.qty) || 0,
			unit_price: parsePesos(line.unitPrice)
		})),
		rentalDays: parseQuantity(draft.rentalDays) || 0,
		discount: { percent: parseQuantity(draft.discountPercent) || 0 },
		transportCost: parsePesos(draft.transport)
	});
}

/** The address picking a client fills: an order's delivery, a quote's «Lugar del evento». */
export type Place = { address1: string; address2: string };

/** What picking a client changes, for the form to apply: the draft, and the place when filled. */
export type PickedClient = { draft: PricedDraft; place?: Place };

// A username as the field shows it: with its `@`, or empty.
export function whatsappOf(username: string | null): string {
	return null === username ? '' : formatWhatsapp(username);
}

/**
 * The client's phone, username and address fill the document's, each noted when it changed.
 * `place` is null when there's none to fill (an order picked up at the warehouse).
 */
export function pickClient(
	draft: PricedDraft,
	candidate: ClientCandidate,
	place: Place | null
): PickedClient {
	const note = `Cambió al escoger a ${candidate.fullName}.`;
	const phone = formatPhone(candidate.phone);
	const whatsapp = whatsappOf(candidate.whatsapp);
	const picked = {
		...draft,
		clientName: candidate.fullName,
		phone,
		phoneNote: phone === draft.phone ? '' : note,
		whatsapp,
		whatsappNote: whatsapp === draft.whatsapp ? '' : note,
		addressNote: '',
		nameMatches: [],
		phoneMatches: []
	};
	if (null === place || null === candidate.address1) {
		return { draft: picked };
	}
	const filled = { address1: candidate.address1, address2: candidate.address2 ?? '' };
	const isSame = filled.address1 === place.address1 && filled.address2 === place.address2;
	return { draft: { ...picked, addressNote: isSame ? '' : note }, place: filled };
}

/** «Cliente nuevo» starts blank: name, phone, username, and the place when there's one. */
export function pickNewClient(draft: PricedDraft, place: Place | null): PickedClient {
	const blank = { clientName: '', phone: '', whatsapp: '' };
	const warnings = {
		phoneNote: '',
		whatsappNote: '',
		addressNote: '',
		nameMatches: [],
		phoneMatches: []
	};
	const blanked = { draft: { ...draft, ...blank, ...warnings } };
	return null === place ? blanked : { ...blanked, place: { address1: '', address2: '' } };
}

function isBlank(typed: string): boolean {
	return '' === typed.trim();
}

// A blank number posts null, so the server names the field to fill in.
function numberOrNull(typed: string): number | null {
	return isBlank(typed) ? null : parseQuantity(typed);
}

// A catalog line's name is frozen by the server; an other product's is what was typed.
function linePayload(line: FormLine) {
	const name = isOtherProduct({ product_id: line.productId }) ? { name: line.name } : {};
	return {
		product_id: line.productId,
		...name,
		qty: numberOrNull(line.qty),
		unit_price: isBlank(line.unitPrice) ? null : parsePesos(line.unitPrice)
	};
}

// What both documents post alike. «Cliente nuevo» is a null client; none picked, none posted.
function sharedPart(draft: PricedDraft) {
	return {
		client_id: 'new' === draft.choice ? null : (draft.choice ?? undefined),
		client_name: draft.clientName,
		client_phone: draft.phone,
		client_whatsapp: draft.whatsapp,
		rental_days: numberOrNull(draft.rentalDays),
		items: draft.lines.map(linePayload),
		discount_percent: isBlank(draft.discountPercent)
			? undefined
			: parseQuantity(draft.discountPercent),
		observations: draft.observations
	};
}

/** An order's part of the post: a blank transport is left out, so the server's default saves $0. */
export function orderPayloadPart(draft: PricedDraft) {
	const { items, ...part } = sharedPart(draft);
	const transport = isBlank(draft.transport) ? undefined : parsePesos(draft.transport);
	return { ...part, order_items: items, transport_cost: transport };
}

/** A quote's part of the post: a blank transport is null, «Por acordar». */
export function quotePayloadPart(draft: PricedDraft) {
	const { items, ...part } = sharedPart(draft);
	const transport = isBlank(draft.transport) ? null : parsePesos(draft.transport);
	return { ...part, quote_items: items, transport_cost: transport };
}
