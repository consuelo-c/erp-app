import { expect, test } from 'vitest';
import type { ClientCandidate } from '$lib/server/services/contacts';
import {
	addOtherProduct,
	draftFrom,
	draftTotals,
	emptyDraft,
	orderPayloadPart,
	pickClient,
	pickNewClient,
	quotePayloadPart,
	type PricedDraft
} from './priced-draft';

const LINE = {
	productId: 7,
	name: 'Silla Tiffany',
	listPrice: 2500,
	qty: '120',
	unitPrice: '$2.500'
};

function typedDraft(changes: Partial<PricedDraft> = {}): PricedDraft {
	return {
		...emptyDraft(),
		choice: 12,
		clientName: 'Postobón S.A.',
		phone: '310 442 8890',
		whatsapp: '@postobon',
		rentalDays: '2',
		lines: [LINE],
		discountPercent: '10',
		observations: 'Portería 3',
		...changes
	};
}

test("an order's blank transport is left out, so the server saves $0", () => {
	expect(orderPayloadPart(typedDraft())).toEqual({
		client_id: 12,
		client_name: 'Postobón S.A.',
		client_phone: '310 442 8890',
		client_whatsapp: '@postobon',
		rental_days: 2,
		order_items: [{ product_id: 7, qty: 120, unit_price: 2500 }],
		discount_percent: 10,
		observations: 'Portería 3'
	});
});

test("a quote's blank transport is sent as null, «Por acordar»", () => {
	const part = quotePayloadPart(typedDraft({ transport: '  ' }));
	expect(part).toMatchObject({
		transport_cost: null,
		quote_items: [{ product_id: 7, qty: 120, unit_price: 2500 }]
	});
	expect(part).not.toHaveProperty('order_items');
});

test('a typed transport is posted by both', () => {
	expect(orderPayloadPart(typedDraft({ transport: '$180.000' })).transport_cost).toBe(180000);
	expect(quotePayloadPart(typedDraft({ transport: '$0' })).transport_cost).toBe(0);
});

test('blank numbers post as null and a blank discount is left out, so the server saves 0 %; «Cliente nuevo» is a null client', () => {
	const draft = typedDraft({
		choice: 'new',
		rentalDays: '',
		discountPercent: '',
		lines: [{ ...LINE, qty: ' ', unitPrice: '' }]
	});
	const part = orderPayloadPart(draft);
	expect(part).toMatchObject({
		client_id: null,
		rental_days: null,
		order_items: [{ product_id: 7, qty: null, unit_price: null }]
	});
	expect(part.discount_percent).toBeUndefined();
	expect(orderPayloadPart(emptyDraft()).client_id).toBeUndefined();
});

const ANA: ClientCandidate = {
	id: 31,
	fullName: 'Ana Restrepo',
	phone: '573001112233',
	whatsapp: 'AnaR',
	address1: 'Cra. 43A #1-50',
	address2: 'Torre 2',
	isBanned: false
};

const NOTE = 'Cambió al escoger a Ana Restrepo.';

const SIMILAR = [{ id: 7, fullName: 'Ana María Restrepo' }];

test("picking a client drops «Cliente nuevo»'s similar-contact warnings", () => {
	const draft = typedDraft({ choice: 'new', nameMatches: SIMILAR, phoneMatches: SIMILAR });
	const { draft: picked } = pickClient(draft, ANA, null);
	expect(picked.nameMatches).toEqual([]);
	expect(picked.phoneMatches).toEqual([]);
});

test('«Cliente nuevo» starts with no similar-contact warnings, even after an earlier one', () => {
	const draft = typedDraft({ choice: 'new', nameMatches: SIMILAR, phoneMatches: SIMILAR });
	const { draft: blanked } = pickNewClient(draft, null);
	expect(blanked.nameMatches).toEqual([]);
	expect(blanked.phoneMatches).toEqual([]);
});

test('picking a client fills its name, phone, username and the place, noting what changed', () => {
	const draft = typedDraft({ choice: 31, picked: ANA, phone: '300 111 2233' });
	const place = { address1: 'Hacienda Fizebad', address2: '' };
	expect(pickClient(draft, ANA, place)).toEqual({
		draft: {
			...draft,
			clientName: 'Ana Restrepo',
			phone: '300 111 2233',
			whatsapp: '@AnaR',
			phoneNote: '',
			whatsappNote: NOTE,
			addressNote: NOTE
		},
		place: { address1: 'Cra. 43A #1-50', address2: 'Torre 2' }
	});
});

test('a place the client already has is filled with no note', () => {
	const draft = typedDraft({ addressNote: NOTE });
	const place = { address1: 'Cra. 43A #1-50', address2: 'Torre 2' };
	const { draft: picked, place: filled } = pickClient(draft, ANA, place);
	expect(picked.addressNote).toBe('');
	expect(filled).toEqual(place);
});

test('with no place, or a client with no address, the place is left alone and its note cleared', () => {
	const draft = typedDraft({ addressNote: NOTE });
	expect(pickClient(draft, ANA, null).place).toBeUndefined();
	expect(pickClient(draft, ANA, null).draft.addressNote).toBe('');
	const homeless = { ...ANA, address1: null, address2: null };
	const place = { address1: 'Hacienda Fizebad', address2: '' };
	expect(pickClient(draft, homeless, place).place).toBeUndefined();
	expect(pickClient(draft, homeless, place).draft.addressNote).toBe('');
});

test('a new client blanks the name, phone, username, notes and the place, if any', () => {
	const draft = typedDraft({
		choice: 'new',
		phoneNote: NOTE,
		whatsappNote: NOTE,
		addressNote: NOTE
	});
	const blanked = {
		...draft,
		clientName: '',
		phone: '',
		whatsapp: '',
		phoneNote: '',
		whatsappNote: '',
		addressNote: ''
	};
	expect(pickNewClient(draft, { address1: 'Hacienda Fizebad', address2: 'Salón' })).toEqual({
		draft: blanked,
		place: { address1: '', address2: '' }
	});
	expect(pickNewClient(draft, null)).toEqual({ draft: blanked });
});

const SILLA = {
	product_id: 7,
	name: 'Silla Tiffany',
	list_price: 2500,
	qty: 120,
	unit_price: 2200,
	line_total: 528000
};

const SAVED = {
	clientId: 31,
	client: { name: 'Ana Restrepo', phone: '573001112233', whatsapp: 'AnaR' },
	items: [SILLA],
	rentalDays: 2,
	discount: 0,
	discountPercent: null,
	observations: null
};

test("an order's draft: its client as its snapshot, its lines, its money as typed text", () => {
	const order = {
		...SAVED,
		discount: 52800,
		discountPercent: 10,
		transportCost: 180000,
		observations: 'Portería 3'
	};
	expect(draftFrom(order, true)).toEqual({
		choice: 31,
		picked: {
			id: 31,
			fullName: 'Ana Restrepo',
			phone: '573001112233',
			whatsapp: 'AnaR',
			address1: null,
			address2: null,
			isBanned: true
		},
		clientName: 'Ana Restrepo',
		phone: '300 111 2233',
		whatsapp: '@AnaR',
		lines: [
			{ productId: 7, name: 'Silla Tiffany', listPrice: 2500, qty: '120', unitPrice: '$2.200' }
		],
		rentalDays: '2',
		discountPercent: '10',
		discountNote: '',
		transport: '$180.000',
		observations: 'Portería 3',
		phoneNote: '',
		whatsappNote: '',
		addressNote: '',
		nameMatches: [],
		phoneMatches: []
	});
});

test("a quote's draft: «Por acordar» is a blank transport, $0 is $0, no discount is blank", () => {
	const quote = { ...SAVED, client: { ...SAVED.client, whatsapp: null }, transportCost: null };
	expect(draftFrom(quote, false)).toMatchObject({
		transport: '',
		discountPercent: '',
		discountNote: '',
		observations: '',
		whatsapp: ''
	});
	expect(draftFrom({ ...quote, transportCost: 0 }, false).transport).toBe('$0');
});

test('the totals are worked out from the typed text, a blank transport counting as 0', () => {
	const draft = typedDraft({
		lines: [LINE, { ...LINE, productId: 8, qty: '12', unitPrice: '$12.000' }, { ...LINE, qty: '' }],
		transport: ''
	});
	const expected = {
		lineTotals: [600000, 288000, 0],
		itemsTotal: 888000,
		discount: 88800,
		orderTotal: 799200
	};
	expect(draftTotals(draft)).toEqual(expected);
	expect(draftTotals({ ...draft, transport: '$180.000' }).orderTotal).toBe(
		expected.orderTotal + 180000
	);
	expect(draftTotals({ ...draft, rentalDays: '' }).itemsTotal).toBe(0);
});

test("a legacy discount's draft starts at its rounded percentage, noting that saving recalculates it", () => {
	// $50.000 off $430.000 is 11,6 %.
	const line = { ...SILLA, qty: 1, unit_price: 215000, line_total: 430000 };
	const legacy = { ...SAVED, items: [line], discount: 50000, transportCost: 0 };
	expect(draftFrom(legacy, false)).toMatchObject({
		discountPercent: '12',
		discountNote: 'Era de $50.000: al guardar se recalcula con el porcentaje.'
	});
});

test('a 0 % discount is blank, and the totals take the typed percentage of the items only', () => {
	const none = { ...SAVED, discountPercent: 0, transportCost: 0 };
	expect(draftFrom(none, false)).toMatchObject({ discountPercent: '', discountNote: '' });
	const draft = typedDraft({ discountPercent: '100', transport: '$180.000' });
	expect(draftTotals(draft)).toMatchObject({ discount: 600000, orderTotal: 180000 });
	expect(draftTotals(typedDraft({ discountPercent: ' ' })).discount).toBe(0);
});

test('each «Otro producto» picked adds a blank line, numbered below the lowest id', () => {
	const once = addOtherProduct([LINE]);
	expect(once).toEqual([LINE, { productId: -1, name: '', listPrice: 0, qty: '1', unitPrice: '' }]);
	const kept = { ...once[1], productId: -3 };
	expect(addOtherProduct([LINE, kept]).map((line) => line.productId)).toEqual([7, -3, -4]);
});

test('an other-product line posts its typed name, charged once in the totals', () => {
	const aguardiente = {
		productId: -1,
		name: ' Aguardiente ',
		listPrice: 0,
		qty: '10',
		unitPrice: '$50.000'
	};
	const draft = typedDraft({ rentalDays: '3', discountPercent: '', lines: [LINE, aguardiente] });
	expect(orderPayloadPart(draft).order_items).toEqual([
		{ product_id: 7, qty: 120, unit_price: 2500 },
		{ product_id: -1, name: ' Aguardiente ', qty: 10, unit_price: 50000 }
	]);
	expect(draftTotals(draft).lineTotals).toEqual([900000, 500000]);
});
