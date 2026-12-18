import { formatPesos } from '#lib/format.ts';
import { parsePesos, parseQuantity } from '#lib/payroll.ts';
import { formatPhone } from '#lib/phone.ts';
import { formatWhatsapp } from '#lib/whatsapp.ts';
import {
	calculateOrderTotals,
	isOtherProduct,
	roundedDiscountPercent,
	type OrderTotals
} from '#lib/orders.ts';
import type { ClientCandidate, ContactMatch } from '#lib/server/services/contacts.ts';
import type { ClientAttributes, OrderItem } from '#lib/server/services/priced-documents.ts';

export type FormLine = {
	productId: number;
	name: string;
	listPrice: number;
	qty: string;
	unitPrice: string;
};

export function toFormLine(item: OrderItem): FormLine {
	return {
		productId: item.product_id,
		name: item.name,
		listPrice: item.list_price,
		qty: String(item.qty),
		unitPrice: formatPesos(item.unit_price)
	};
}

export function addOtherProduct(lines: FormLine[]): FormLine[] {
	const lowest = Math.min(0, ...lines.map((line) => line.productId));
	return [...lines, { productId: lowest - 1, name: '', listPrice: 0, qty: '1', unitPrice: '' }];
}

export type ClientChoice = number | 'new' | null;

export type PricedDraft = {
	choice: ClientChoice;
	picked: ClientCandidate | null;
	clientName: string;
	phone: string;
	whatsapp: string;
	lines: FormLine[];
	rentalDays: string;
	discountPercent: string;
	discountNote: string;
	transport: string;
	observations: string;
	phoneNote: string;
	whatsappNote: string;
	addressNote: string;
	nameMatches: ContactMatch[];
	phoneMatches: ContactMatch[];
};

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

export type SavedPricedDocument = {
	clientId: number;
	client: ClientAttributes;
	items: OrderItem[];
	rentalDays: number;
	discount: number;
	discountPercent: number | null;
	transportCost: number | null;
	observations: string | null;
};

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

export type Place = { address1: string; address2: string };

export type PickedClient = { draft: PricedDraft; place?: Place };

export function whatsappOf(username: string | null): string {
	return null === username ? '' : formatWhatsapp(username);
}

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

function numberOrNull(typed: string): number | null {
	return isBlank(typed) ? null : parseQuantity(typed);
}

function linePayload(line: FormLine) {
	const name = isOtherProduct({ product_id: line.productId }) ? { name: line.name } : {};
	return {
		product_id: line.productId,
		...name,
		qty: numberOrNull(line.qty),
		unit_price: isBlank(line.unitPrice) ? null : parsePesos(line.unitPrice)
	};
}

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

export function orderPayloadPart(draft: PricedDraft) {
	const { items, ...part } = sharedPart(draft);
	const transport = isBlank(draft.transport) ? undefined : parsePesos(draft.transport);
	return { ...part, order_items: items, transport_cost: transport };
}

export function quotePayloadPart(draft: PricedDraft) {
	const { items, ...part } = sharedPart(draft);
	const transport = isBlank(draft.transport) ? null : parsePesos(draft.transport);
	return { ...part, quote_items: items, transport_cost: transport };
}
