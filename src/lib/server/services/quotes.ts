// Cotizaciones: an order without its trips or its money, and with a validity of its own. What it
// shares with the order is code, not rows: its client, lines, money columns, audited writes,
// timeline, edit diff and client link run on the priced-document core (`priced-documents.ts`),
// never redefined here. Nothing here reaches `orders`' readers or `cash_movements`, and no quote is
// ever deleted.

import { z } from 'zod';
import { addDays, getInstantDate, getTodaysDate } from '$lib/datetime';
import { calculateOrderTotals, isOtherProduct } from '$lib/orders';
import {
	getQuoteState,
	QUOTE_STATE_SQL,
	QUOTE_STATES,
	toOrderMethods,
	TRANSPORTED_BY,
	type OrderMethods,
	type QuoteState,
	type TransportedBy
} from '$lib/quotes';
import { POLICIES } from '$lib/roles';
import { refusedFor, requireRole, type Actor } from '../actor';
import { auditedUpdate } from '../audit';
import { describeQuoteEdit, type OrderChange } from '../order-changes';
import { invalid, messageRefusal, refusal, type Refusal, type SaveResult } from '../result';
import { foldedSql, optional, paginate, searchTextSchema } from '../query';
import {
	blankable,
	clientAttributesSchema,
	clientInputShape,
	discountAttributesShape,
	discountInputSchema,
	jsonColumn,
	linesInputSchema,
	orderItemsSchema,
	pricedDocuments,
	readDiscount,
	withLineTotals,
	type ClientAttributes,
	type DiscountAttributes,
	type DocumentDiscount,
	type EditedFieldsOf,
	type IdQuery,
	type OrderItem
} from './priced-documents';
import { queryAvailability, type Availability } from './inventory';
import { firstNoteStatements, hasNotesSql, readNotes, type Note } from './notes';
import { listCatalogProducts, type CatalogProduct } from './products';
import {
	getContact,
	isAutoDocument,
	searchClause,
	toClientCandidate,
	type ClientCandidate,
	type Contact
} from './contacts';
import { COMPANY_SETTINGS, readSettings, type CompanySettings } from './settings';

const textSchema = z.string().min(1);

// The second line of «Lugar del evento» completes the first, as on an order's trip.
function hasFirstAddressLine(attributes: { address_1?: string; address_2?: string }): boolean {
	return undefined === attributes.address_2 || undefined !== attributes.address_1;
}

// SQLite validates nothing: checked on write and on read. A new key is a code change.
export const quoteAttributesSchema = z
	.strictObject({
		address_1: textSchema.optional(),
		address_2: textSchema.optional(),
		/** «Observaciones para el cliente»: on its page and the printout. */
		observations: textSchema.optional(),
		...discountAttributesShape
	})
	.refine(hasFirstAddressLine, 'The second address line needs the first');

export type QuoteAttributes = z.infer<typeof quoteAttributesSchema>;

const transportInputSchema = z
	.number('Escribe el transporte en pesos')
	.int('Escribe el transporte en pesos')
	.min(0, 'No puede ser negativo');

// Any total sent along is ignored: the service works them out. An empty transport is «por
// acordar», stored NULL; 0 is a real price, for a client who picks up.
const quoteInputSchema = z
	.object({
		...clientInputShape,
		event_date: blankable.pipe(z.iso.date('Escoge la fecha del evento').nullable()),
		valid_until: z.iso.date('Escoge hasta cuándo es válida'),
		rental_days: z.number('Escribe los días cobrados').int().min(1, 'Se cobra al menos un día'),
		quote_items: linesInputSchema,
		discount_percent: discountInputSchema,
		transport_cost: transportInputSchema.nullable().default(null),
		// Never tied to the transport cost: «por acordar» and 0 keep their meaning either way.
		transported_by: z.enum(TRANSPORTED_BY, 'Escoge quién transporta'),
		address_1: blankable,
		address_2: blankable,
		observations: blankable,
		// Only a new quote takes «Nota»: its first nota, never part of the quote's row.
		note: z.string().optional()
	})
	.refine((quote) => null === quote.address_2 || null !== quote.address_1, {
		message: 'Escribe la primera línea de la dirección',
		path: ['address_1']
	});

type QuoteInput = z.output<typeof quoteInputSchema>;

export type Quote = DocumentDiscount & {
	id: number;
	state: QuoteState;
	clientId: number;
	orderId: number | null;
	client: ClientAttributes;
	eventDate: string | null;
	validUntil: string;
	rentalDays: number;
	items: OrderItem[];
	itemsTotal: number;
	/** Null is «por acordar». */
	transportCost: number | null;
	transportedBy: TransportedBy;
	quoteTotal: number;
	address1: string | null;
	address2: string | null;
	observations: string | null;
	createdAt: number;
};

type QuoteRow = {
	id: number;
	client_id: number;
	order_id: number | null;
	event_date: string | null;
	valid_until: string;
	rental_days: number;
	client_attributes: string;
	quote_items: string;
	items_total: number;
	transport_cost: number | null;
	transported_by: TransportedBy;
	quote_total: number;
	attributes: string;
	created_at: number;
};

const SELECT_QUOTE = `select id, client_id, order_id, event_date, valid_until, rental_days,
	client_attributes, quote_items, items_total, transport_cost, transported_by, quote_total,
	attributes,
	created_at from quotes`;

function toQuote(row: QuoteRow): Quote {
	const attributes = quoteAttributesSchema.parse(JSON.parse(row.attributes));
	const validity = { orderId: row.order_id, validUntil: row.valid_until };
	return {
		id: row.id,
		state: getQuoteState(validity, getTodaysDate()),
		clientId: row.client_id,
		orderId: row.order_id,
		client: clientAttributesSchema.parse(JSON.parse(row.client_attributes)),
		eventDate: row.event_date,
		validUntil: row.valid_until,
		rentalDays: row.rental_days,
		items: orderItemsSchema.parse(JSON.parse(row.quote_items)),
		itemsTotal: row.items_total,
		...readDiscount(attributes),
		transportCost: row.transport_cost,
		transportedBy: z.enum(TRANSPORTED_BY).parse(row.transported_by),
		quoteTotal: row.quote_total,
		address1: attributes.address_1 ?? null,
		address2: attributes.address_2 ?? null,
		observations: attributes.observations ?? null,
		createdAt: row.created_at
	};
}

const quoteIdSchema = z.coerce.number().int().positive();

const NOT_FOUND: Refusal = messageRefusal('Esa cotización no existe');

// Edits logged before observaciones call them `notes`: the same text, printed for the client.
function renameLegacyNotes(attributes: unknown): unknown {
	if ('object' !== typeof attributes || null === attributes || !('notes' in attributes)) {
		return attributes;
	}
	const { notes, ...rest } = attributes as Record<string, unknown>;
	return { ...rest, observations: notes };
}

// What an edit logs beyond the client and the lines, read back through each column's schema. The
// totals the lines and the discount work out aren't changes of their own: z.object drops them.
// `discount` is the column it was before it moved into `attributes`, so past events still read.
const QUOTE_EDITED_FIELDS = {
	event_date: z.iso.date().nullable().optional(),
	valid_until: z.iso.date().optional(),
	rental_days: z.number().int().optional(),
	discount: z.number().int().optional(),
	transport_cost: z.number().int().nullable().optional(),
	transported_by: z.enum(TRANSPORTED_BY).optional(),
	attributes: jsonColumn(z.preprocess(renameLegacyNotes, quoteAttributesSchema))
};

export type QuoteEditedFields = EditedFieldsOf<'quote_items', typeof QUOTE_EDITED_FIELDS>;

const quotes = pricedDocuments({
	table: 'quotes',
	entityType: 'QUOTE',
	linesColumn: 'quote_items',
	totalColumn: 'quote_total',
	select: SELECT_QUOTE,
	toDocument: toQuote,
	notFound: NOT_FOUND,
	editedFields: QUOTE_EDITED_FIELDS,
	timelineColumns: { orderId: "json_extract(after, '$.order_id')" }
});

/** The quote, with its state as of today in Bogotá, or null when there's no such quote. */
export async function getQuote(
	db: D1Database,
	id: unknown,
	actor: Actor | null
): Promise<Quote | null> {
	requireRole(actor, POLICIES.quotes);
	return quotes.read(db, id);
}

/** The quote a client link names, in any state, with no actor: the client's page trims it. */
export async function getQuoteByToken(db: D1Database, token: unknown): Promise<Quote | null> {
	return quotes.readByToken(db, token);
}

/** What the quote form picks from, read once when it opens. */
export type QuoteFormOptions = {
	products: CatalogProduct[];
	/** A new quote's «Válida hasta», today plus `QUOTES_VALIDITY_DAYS`, and those days for its note. */
	validUntil: string;
	validityDays: number;
};

export async function getQuoteFormOptions(
	db: D1Database,
	actor: Actor | null
): Promise<QuoteFormOptions> {
	requireRole(actor, POLICIES.quotes);
	const [products, settings] = await Promise.all([
		listCatalogProducts(db, actor),
		readSettings(db, ['QUOTES_VALIDITY_DAYS'])
	]);
	const validityDays = settings.QUOTES_VALIDITY_DAYS;
	return { products, validUntil: addDays(getTodaysDate(), validityDays), validityDays };
}

const availabilitySchema = z.object({ event_date: z.iso.date() });

/**
 * Each product's availability around the quote's event, from the day before to the day after, as
 * an order delivered and picked up then would see it; null without an event date. It only informs:
 * a quote reserves nothing and saves whatever it shows.
 */
export async function getQuoteAvailability(
	db: D1Database,
	input: unknown,
	actor: Actor | null
): Promise<Availability[] | null> {
	requireRole(actor, POLICIES.quotes);
	const parsed = availabilitySchema.safeParse(input);
	if (!parsed.success) {
		return null;
	}
	const eventDate = parsed.data.event_date;
	return queryAvailability(db, {
		delivery_date: addDays(eventDate, -1),
		pickup_date: addDays(eventDate, 1),
		order_id: null,
		product_ids: null
	});
}

// A quote can't expire before the day it was made: today for a new one.
function expiresTooSoon(quote: QuoteInput, createdOn: string): Refusal | null {
	if (quote.valid_until >= createdOn) {
		return null;
	}
	return refusal('valid_until', 'No puede ser antes del día en que se hizo la cotización');
}

// Through the schema, so the JSON always has the same keys in the same order: an edit that changes
// nothing produces the same text and logs nothing.
function ownColumns(quote: QuoteInput, discount: DiscountAttributes) {
	const attributes = {
		address_1: quote.address_1 ?? undefined,
		address_2: quote.address_2 ?? undefined,
		observations: quote.observations ?? undefined,
		...discount
	};
	return {
		event_date: quote.event_date,
		valid_until: quote.valid_until,
		transported_by: quote.transported_by,
		attributes: JSON.stringify(quoteAttributesSchema.parse(attributes))
	};
}

/** The columns to store for `quote`, or why it can't be saved. `current` is the quote being edited. */
async function resolveColumns(db: D1Database, quote: QuoteInput, current: Quote | null) {
	const basis = { current, frozenItems: current?.items ?? [] };
	const resolved = await quotes.resolve(db, quote, { basis });
	if ('ok' in resolved) {
		return resolved;
	}
	const { columns, newClient, discount } = resolved;
	return { newClient, columns: { ...columns, ...ownColumns(quote, discount) } };
}

/** A new quote, on a client picked or a new one, valid from today. */
export async function createQuote(
	db: D1Database,
	input: unknown,
	actor: Actor | null
): Promise<SaveResult<{ id: number }>> {
	requireRole(actor, POLICIES.quotes);
	const parsed = quoteInputSchema.safeParse(input);
	if (!parsed.success) {
		return invalid(parsed.error);
	}
	const tooSoon = expiresTooSoon(parsed.data, getTodaysDate());
	if (null !== tooSoon) {
		return tooSoon;
	}
	const resolved = await resolveColumns(db, parsed.data, null);
	if ('ok' in resolved) {
		return resolved;
	}
	const firstNote = firstNoteStatements(db, { subject: 'QUOTE', text: parsed.data.note }, actor);
	const id = await quotes.insert(db, actor, { ...resolved, followUps: () => firstNote });
	return { ok: true, id };
}

// Each refusal is the one rule its read's `allows` and its write share: the role, then the quote's
// state. The writes check the role first with `requireRole`, so only the state's reason reaches them.

// Valid or expired, a quote is edited: that's how an expired one is renewed. A converted one isn't.
function editRefusal(actor: Actor, quote: Pick<Quote, 'orderId'>): string | null {
	return refusedFor(
		actor,
		POLICIES.quotes,
		null === quote.orderId ? null : 'Esta cotización ya se convirtió en pedido: no se puede editar'
	);
}

type EditedQuote = { row: QuoteRow; document: Quote };

// A converted quote is read-only, and «Válida hasta» never falls before the day it was made.
async function prepareEdit(
	db: D1Database,
	actor: Actor,
	{ quote, edited }: { quote: QuoteInput; edited: EditedQuote }
) {
	const { row, document } = edited;
	const notEditable = editRefusal(actor, document);
	if (null !== notEditable) {
		return messageRefusal(notEditable);
	}
	const tooSoon = expiresTooSoon(quote, getInstantDate(row.created_at));
	return tooSoon ?? resolveColumns(db, quote, document);
}

/**
 * The whole form, valid or expired: editing is how an expired quote is renewed. A converted one is
 * read-only. Lines already on it keep their frozen name and price.
 */
export async function updateQuote(
	db: D1Database,
	input: unknown,
	actor: Actor | null
): Promise<SaveResult<{ id: number }>> {
	requireRole(actor, POLICIES.quotes);
	const prepare = (quote: QuoteInput, edited: EditedQuote) =>
		prepareEdit(db, actor, { quote, edited });
	return quotes.update(db, { input, actor, edit: { inputSchema: quoteInputSchema, prepare } });
}

/** A page of the quote list: it never loads the whole table. */
export const QUOTES_PAGE_SIZE = 20;

/** The list's state filter: a state, or all of them. */
export const QUOTE_STATE_FILTERS = [...QUOTE_STATES, 'ALL'] as const;

export type QuoteStateFilter = (typeof QUOTE_STATE_FILTERS)[number];

// The open ones still valid by default; a tampered value is the default too. `page` past the last
// one shows the last.
const listSchema = z.object({
	text: optional(searchTextSchema),
	state: z.enum(QUOTE_STATE_FILTERS).catch('VALID'),
	page: z.coerce.number().int().min(1).catch(1)
});

export type QuoteFilters = z.output<typeof listSchema>;

export type QuoteSummary = {
	id: number;
	clientName: string;
	eventDate: string | null;
	validUntil: string;
	state: QuoteState;
	quoteTotal: number;
	/** Transport «por acordar»: the total leaves it out. */
	isTransportPending: boolean;
	/** Whether it has any nota: the list's «Tiene notas» icon. */
	hasNotes: boolean;
};

/** The filters come back parsed, `page` clamped. `hasQuotes` tells an empty table from no match. */
export type QuotePage = {
	quotes: QuoteSummary[];
	total: number;
	pageCount: number;
	filters: QuoteFilters;
	hasQuotes: boolean;
};

type Clause = { sql: string; params: (string | number)[] };

// The order list's rules, over the quote's own snapshot: never the contact's current name or phone.
function listClauses(filters: QuoteFilters, today: string): Clause[] {
	const columns = {
		textSql: foldedSql("json_extract(client_attributes, '$.name')"),
		phoneSql: "json_extract(client_attributes, '$.phone')",
		whatsappSql: "json_extract(client_attributes, '$.whatsapp')"
	};
	const search = undefined === filters.text ? null : searchClause(filters.text, columns);
	const state =
		'ALL' === filters.state
			? null
			: { sql: `(${QUOTE_STATE_SQL}) = ?`, params: [today, filters.state] };
	return [search, state].filter((clause) => null !== clause);
}

type SummaryRow = {
	id: number;
	client_name: string;
	event_date: string | null;
	valid_until: string;
	order_id: number | null;
	quote_total: number;
	transport_cost: number | null;
	has_notes: number;
};

function toSummary(row: SummaryRow, today: string): QuoteSummary {
	return {
		id: row.id,
		clientName: row.client_name,
		eventDate: row.event_date,
		validUntil: row.valid_until,
		state: getQuoteState({ orderId: row.order_id, validUntil: row.valid_until }, today),
		quoteTotal: row.quote_total,
		isTransportPending: null === row.transport_cost,
		hasNotes: 1 === row.has_notes
	};
}

async function countQuotes(
	db: D1Database,
	{ where, params }: { where: string; params: Clause['params'] }
) {
	const count = await db
		.prepare(
			`select count(*) as total, (select count(*) from quotes) as everyone from quotes where ${where}`
		)
		.bind(...params)
		.first<{ total: number; everyone: number }>();
	return { total: count?.total ?? 0, hasQuotes: 0 < (count?.everyone ?? 0) };
}

/** One page of quotes, newest first, narrowed by every filter at once, in SQL. */
export async function listQuotes(
	db: D1Database,
	input: unknown,
	actor: Actor | null
): Promise<QuotePage> {
	requireRole(actor, POLICIES.quotes);
	const today = getTodaysDate();
	const parsed = listSchema.parse(input ?? {});
	const clauses = listClauses(parsed, today);
	const where = clauses.map((clause) => `(${clause.sql})`).join(' and ') || '1';
	const params = clauses.flatMap((clause) => clause.params);
	const { total, hasQuotes } = await countQuotes(db, { where, params });
	const { page, pageCount, offset } = paginate(total, parsed.page, QUOTES_PAGE_SIZE);
	const filters = { ...parsed, page };
	const { results } = await db
		.prepare(
			`select id, json_extract(client_attributes, '$.name') as client_name, event_date,
			valid_until, order_id, quote_total, transport_cost,
			${hasNotesSql('QUOTE', 'quotes.id')} as has_notes
			from quotes where ${where} order by id desc limit ? offset ?`
		)
		.bind(...params, QUOTES_PAGE_SIZE, offset)
		.all<SummaryRow>();
	const quotes = results.map((row) => toSummary(row, today));
	return { quotes, total, pageCount, filters, hasQuotes };
}

/** What may be done with a quote: null when allowed, else the Spanish reason. */
export type QuoteAllows = { edit: string | null; convert: string | null };

function allowsFor(actor: Actor, quote: Quote): QuoteAllows {
	return { edit: editRefusal(actor, quote), convert: convertRefusal(actor, quote) };
}

/**
 * The quote as its detail reads it: which of its lines hold a product deactivated since, and what
 * may be done with it.
 */
export type QuoteDetail = Quote & {
	inactiveProductIds: number[];
	allows: QuoteAllows;
	/** «Notas internas», newest first: never printed, never on the client's page. */
	notes: Note[];
};

export async function getQuoteDetail(
	db: D1Database,
	id: unknown,
	actor: Actor | null
): Promise<QuoteDetail | null> {
	requireRole(actor, POLICIES.quotes);
	const quote = await getQuote(db, id, actor);
	if (null === quote) {
		return null;
	}
	const [{ results }, notes] = await Promise.all([
		db
			.prepare(
				'select id from products where active = 0 and id in (select value from json_each(?))'
			)
			.bind(JSON.stringify(quote.items.map((item) => item.product_id)))
			.all<{ id: number }>(),
		readNotes(db, { subject: 'QUOTE', id: quote.id }, actor)
	]);
	const inactiveProductIds = results.map((row) => row.id);
	return { ...quote, inactiveProductIds, allows: allowsFor(actor, quote), notes };
}

/** One row of a quote's timeline. The edit's fields stay in `events` until it's expanded. */
export type QuoteTimelineEntry = {
	id: number;
	action: 'CREATED' | 'EDITED' | 'CONVERTED';
	/** The order a `CONVERTED` created. */
	orderId: number | null;
	actorUsername: string;
	createdAt: number;
};

/** The quote's events, newest first, every one for every role that reaches it. Null: no such quote. */
export async function getQuoteTimeline(
	db: D1Database,
	id: unknown,
	actor: Actor | null
): Promise<QuoteTimelineEntry[] | null> {
	requireRole(actor, POLICIES.quotes);
	return quotes.readTimeline<QuoteTimelineEntry>(db, id);
}

const changeInputSchema = z.object({ quote: quoteIdSchema, event: quoteIdSchema });

/** One edit's diff, fetched when its timeline row opens. Null for an event that isn't an edit of that quote. */
export async function getQuoteChange(
	db: D1Database,
	input: unknown,
	actor: Actor | null
): Promise<OrderChange[] | null> {
	requireRole(actor, POLICIES.quotes);
	const parsed = changeInputSchema.safeParse(input);
	if (!parsed.success) {
		return null;
	}
	const edit = await quotes.readEdit(db, {
		documentId: parsed.data.quote,
		eventId: parsed.data.event
	});
	return null === edit ? null : describeQuoteEdit(edit.before, edit.after);
}

/** A quote's terms, as the form fills a new one from them. */
export type QuoteDraft = Pick<
	Quote,
	| 'clientId'
	| 'client'
	| 'address1'
	| 'address2'
	| 'rentalDays'
	| 'items'
	| 'discount'
	| 'discountPercent'
	| 'transportCost'
	| 'transportedBy'
	| 'observations'
>;

/**
 * «Duplicar» from a quote, or «Cotizar de nuevo» from an order: the new quote's draft, where it came
 * from, and the inactive products it left out. The new quote keeps no link to its source.
 */
export type QuoteDuplicate = {
	source: { kind: 'QUOTE' | 'ORDER'; id: number };
	draft: QuoteDraft;
	removed: string[];
};

type CatalogPrice = { id: number; name: string; rental_price: number };

// Today's name and list price of each active product among `productIds`.
async function readActivePrices(
	db: D1Database,
	productIds: number[]
): Promise<Map<number, CatalogPrice>> {
	const { results } = await db
		.prepare(
			`select id, name, rental_price from products
			where active = 1 and id in (select value from json_each(?))`
		)
		.bind(JSON.stringify(productIds))
		.all<CatalogPrice>();
	return new Map(results.map((product) => [product.id, product]));
}

// Each line at today's catalog name and list price, charged at that price and totalled by the one
// formula; an inactive product's line is left out and named. An other product has no catalog
// price: it's kept as it was typed.
function repriceLines(quote: QuoteDraft, prices: Map<number, CatalogPrice>) {
	const isKept = (item: OrderItem) => isOtherProduct(item) || prices.has(item.product_id);
	const repriced = quote.items.filter(isKept).map((item) => {
		if (isOtherProduct(item)) {
			return item;
		}
		const { name, rental_price: price } = prices.get(item.product_id) as CatalogPrice;
		return { ...item, name, list_price: price, unit_price: price };
	});
	const items = withLineTotals(repriced, quote.rentalDays);
	const removed = quote.items.filter((item) => !isKept(item)).map((item) => item.name);
	return { items, removed };
}

/**
 * The one rule for «Duplicar» and «Cotizar de nuevo»: a fresh quote at today's prices, for a client
 * who repeats its event or books it again. Each line takes the catalog's name and list price, and
 * charges that price; what was negotiated isn't carried. An inactive product is left out and named.
 * The event date and «Válida hasta» are the form's: empty, and today's default. Writes nothing.
 */
export async function freshDraft(
	db: D1Database,
	terms: QuoteDraft
): Promise<Pick<QuoteDuplicate, 'draft' | 'removed'>> {
	const productIds = terms.items.map((item) => item.product_id);
	const { items, removed } = repriceLines(terms, await readActivePrices(db, productIds));
	return { draft: { ...terms, items, discount: copiedDiscount(terms, items) }, removed };
}

// A percentage is worked out again on the copy's lines; a legacy discount carries its pesos.
function copiedDiscount(terms: QuoteDraft, items: OrderItem[]): number {
	if (null === terms.discountPercent) {
		return terms.discount;
	}
	const discount = { percent: terms.discountPercent };
	const pricing = { lines: items, rentalDays: terms.rentalDays, discount, transportCost: 0 };
	return calculateOrderTotals(pricing).discount;
}

/** «Duplicar»: quote `id`'s terms, fresh. Null: no such quote. */
export async function getQuoteDuplicate(
	db: D1Database,
	id: unknown,
	actor: Actor | null
): Promise<QuoteDuplicate | null> {
	const quote = await getQuote(db, id, actor);
	if (null === quote) {
		return null;
	}
	const { clientId, client, address1, address2, rentalDays, items, transportCost } = quote;
	const { discount, discountPercent } = quote;
	const terms = {
		clientId,
		client,
		address1,
		address2,
		rentalDays,
		items,
		discount,
		discountPercent,
		transportCost
	};
	const { observations, transportedBy } = quote;
	const fresh = await freshDraft(db, { ...terms, observations, transportedBy });
	return { source: { kind: 'QUOTE', id: quote.id }, ...fresh };
}

/**
 * «Convertir en pedido»: the quote, and its client as the contact is today, for the order form;
 * the trips' methods «Quién transporta» starts them with, still editable; the holidays' dates,
 * which the trips' default dates skip.
 */
export type QuoteConversion = {
	quote: Quote;
	client: ClientCandidate;
	methods: OrderMethods;
	holidayDates: string[];
	/** Null when the form may convert it, else why not. */
	allows: Pick<QuoteAllows, 'convert'>;
};

// Converting creates an order, so it takes orders' roles. A converted quote is never converted
// again; an expired one is renewed first, by editing it.
function convertRefusal(actor: Actor, quote: Quote): string | null {
	return refusedFor(actor, POLICIES.orders, convertStateRefusal(quote));
}

function convertStateRefusal(quote: Quote): string | null {
	if ('CONVERTED' === quote.state) {
		return `La cotización #${quote.id} ya se convirtió en pedido.`;
	}
	if ('EXPIRED' === quote.state) {
		return `La cotización #${quote.id} está vencida: edítala con una nueva fecha de vigencia para convertirla.`;
	}
	return null;
}

/** The quote «Guardar pedido» may convert, or why it can't: missing, converted or expired. */
export async function getConvertibleQuote(
	db: D1Database,
	id: unknown,
	actor: Actor | null
): Promise<Quote | Refusal> {
	requireRole(actor, POLICIES.quotes);
	const quote = await quotes.read(db, id);
	if (null === quote) {
		return NOT_FOUND;
	}
	const reason = convertRefusal(actor, quote);
	return null === reason ? quote : messageRefusal(reason);
}

/** What the order form opens filled with. Writes nothing: only «Guardar pedido» converts. Null: no such quote. */
export async function getQuoteConversion(
	db: D1Database,
	id: unknown,
	actor: Actor | null
): Promise<QuoteConversion | null> {
	requireRole(actor, POLICIES.quotes);
	const quote = await getQuote(db, id, actor);
	if (null === quote) {
		return null;
	}
	// The contact is the quote's foreign key: it's always there.
	const client = toClientCandidate((await getContact(db, quote.clientId, actor)) as Contact);
	const { PAYROLL_HOLIDAYS: holidays } = await readSettings(db, ['PAYROLL_HOLIDAYS']);
	const methods = toOrderMethods(quote.transportedBy);
	const holidayDates = holidays.map((holiday) => holiday.date);
	return {
		quote,
		client,
		methods,
		holidayDates,
		allows: { convert: convertRefusal(actor, quote) }
	};
}

/**
 * The converted quote's side of its order's batch: its `order_id`, and its CONVERTED event's, from
 * the order's id query: by then `last_insert_rowid()` is the order's own event.
 */
export function quoteLinkStatements(
	db: D1Database,
	actor: Actor,
	{ quote, idQuery }: { quote: Pick<Quote, 'id' | 'orderId'>; idQuery: IdQuery }
): D1PreparedStatement[] {
	return auditedUpdate(db, {
		table: 'quotes',
		entityType: 'QUOTE',
		actor,
		id: quote.id,
		current: { order_id: quote.orderId },
		changes: {},
		computed: { order_id: { ...idQuery, isLogged: true } },
		action: 'CONVERTED'
	});
}

/**
 * The token of the quote's client page, for «Copiar enlace del cliente», in any state. Kept out of
 * `getQuote`: no staff screen shows it as text.
 */
export async function getQuotePublicToken(
	db: D1Database,
	id: number,
	actor: Actor | null
): Promise<string | null> {
	requireRole(actor, POLICIES.quotes);
	return quotes.readPublicToken(db, id);
}

/** The quote order `orderId` came from, read through `quotes.order_id`: null for most orders. */
export async function getSourceQuoteId(
	db: D1Database,
	orderId: number,
	actor: Actor | null
): Promise<number | null> {
	requireRole(actor, POLICIES.quotes);
	const row = await db
		.prepare('select id from quotes where order_id = ?')
		.bind(orderId)
		.first<{ id: number }>();
	return row?.id ?? null;
}

/**
 * The half-letter quote, in any state. `document` is the contact's NIT or cédula as it is when
 * printed, or null when it's an automatic one: nothing prints in its place.
 */
export type QuotePrintout = { quote: Quote; document: string | null; company: CompanySettings };

export async function getQuotePrintout(
	db: D1Database,
	id: unknown,
	actor: Actor | null
): Promise<QuotePrintout | null> {
	requireRole(actor, POLICIES.quotes);
	const [quote, company] = await Promise.all([
		getQuote(db, id, actor),
		readSettings(db, COMPANY_SETTINGS)
	]);
	if (null === quote) {
		return null;
	}
	const contact = await db
		.prepare('select document_id from contacts where id = ?')
		.bind(quote.clientId)
		.first<{ document_id: string }>();
	const documentId = contact?.document_id ?? null;
	const document = null === documentId || isAutoDocument(documentId) ? null : documentId;
	return { quote, document, company };
}
