import { z } from 'zod';
import { addDays, getInstantDate, getTodaysDate } from '#lib/datetime.ts';
import { calculateOrderTotals, isOtherProduct } from '#lib/orders.ts';
import {
	getQuoteState,
	toOrderMethods,
	TRANSPORTED_BY,
	type OrderMethods,
	type QuoteState,
	type TransportedBy
} from '#lib/quotes.ts';
import { holdsAnyRole, POLICIES } from '#lib/roles.ts';
import type { VacationSeason } from '#lib/vacation-seasons.ts';
import { refusedFor, requireRole, type Actor } from '../actor';
import { auditedUpdate, nowInSeconds } from '../audit';
import { describeQuoteEdit, type OrderChange } from '../order-changes';
import { invalid, messageRefusal, refusal, type Refusal, type SaveResult } from '../result';
import {
	foldedSql,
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
	isBannedClient,
	isAutoDocument,
	searchClause,
	toClientCandidate,
	type ClientCandidate,
	type Contact
} from './contacts';
import { COMPANY_SETTINGS, readSettings, type CompanySettings } from './settings';

const textSchema = z.string().min(1);

function hasFirstAddressLine(attributes: { address_1?: string; address_2?: string }): boolean {
	return undefined === attributes.address_2 || undefined !== attributes.address_1;
}

const ownAttributesShape = {
	address_1: textSchema.optional(),
	address_2: textSchema.optional(),
	observations: textSchema.optional(),
	...discountAttributesShape
};

const quoteAttributesObject = z.strictObject({
	...ownAttributesShape,
	transported_by: z.enum(TRANSPORTED_BY),
	valid_until: z.iso.date(),
	cancelled_at: z.number().int().optional()
});

export const quoteAttributesSchema = quoteAttributesObject.refine(
	hasFirstAddressLine,
	'The second address line needs the first'
);

const editedAttributesSchema = quoteAttributesObject
	.extend({
		transported_by: quoteAttributesObject.shape.transported_by.optional(),
		valid_until: quoteAttributesObject.shape.valid_until.optional()
	})
	.refine(hasFirstAddressLine, 'The second address line needs the first');

export type QuoteAttributes = z.infer<typeof quoteAttributesSchema>;

const transportInputSchema = z
	.number('Escribe el transporte en pesos')
	.int('Escribe el transporte en pesos')
	.min(0, 'No puede ser negativo');

const quoteInputSchema = z
	.object({
		...clientInputShape,
		event_date: blankable.pipe(z.iso.date('Escoge la fecha del evento')),
		valid_until: z.iso.date('Escoge hasta cuándo es válida'),
		rental_days: z.number('Escribe los días cobrados').int().min(1, 'Se cobra al menos un día'),
		quote_items: linesInputSchema,
		discount_percent: discountInputSchema,
		transport_cost: transportInputSchema.nullable().default(null),
		transported_by: z.enum(TRANSPORTED_BY, 'Escoge quién transporta'),
		address_1: blankable,
		address_2: blankable,
		observations: blankable,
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
	rental_days: number;
	client_attributes: string;
	quote_items: string;
	items_total: number;
	transport_cost: number | null;
	quote_total: number;
	attributes: string;
	created_at: number;
};

const SELECT_QUOTE = `select id, client_id, order_id, event_date, rental_days,
	client_attributes, quote_items, items_total, transport_cost, quote_total,
	attributes,
	created_at from quotes`;

function toQuote(row: QuoteRow): Quote {
	const attributes = quoteAttributesSchema.parse(JSON.parse(row.attributes));
	const validity = {
		orderId: row.order_id,
		cancelledAt: attributes.cancelled_at ?? null,
		validUntil: attributes.valid_until
	};
	return {
		id: row.id,
		state: getQuoteState(validity, getTodaysDate()),
		clientId: row.client_id,
		orderId: row.order_id,
		client: clientAttributesSchema.parse(JSON.parse(row.client_attributes)),
		eventDate: row.event_date,
		validUntil: attributes.valid_until,
		rentalDays: row.rental_days,
		items: orderItemsSchema.parse(JSON.parse(row.quote_items)),
		itemsTotal: row.items_total,
		...readDiscount(attributes),
		transportCost: row.transport_cost,
		transportedBy: attributes.transported_by,
		quoteTotal: row.quote_total,
		address1: attributes.address_1 ?? null,
		address2: attributes.address_2 ?? null,
		observations: attributes.observations ?? null,
		createdAt: row.created_at
	};
}

const quoteIdSchema = z.coerce.number().int().positive();

const NOT_FOUND: Refusal = messageRefusal('Esa cotización no existe');

function renameLegacyNotes(attributes: unknown): unknown {
	if ('object' !== typeof attributes || null === attributes || !('notes' in attributes)) {
		return attributes;
	}
	const { notes, ...rest } = attributes as Record<string, unknown>;
	return { ...rest, observations: notes };
}

const QUOTE_EDITED_FIELDS = {
	event_date: z.iso.date().nullable().optional(),
	valid_until: z.iso.date().optional(),
	rental_days: z.number().int().optional(),
	discount: z.number().int().optional(),
	transport_cost: z.number().int().nullable().optional(),
	transported_by: z.enum(TRANSPORTED_BY).optional(),
	attributes: jsonColumn(z.preprocess(renameLegacyNotes, editedAttributesSchema))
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

export async function getQuote(
	db: D1Database,
	id: unknown,
	actor: Actor | null
): Promise<Quote | null> {
	requireRole(actor, POLICIES.quotes);
	return quotes.read(db, id);
}

export async function getQuoteByToken(db: D1Database, token: unknown): Promise<Quote | null> {
	return quotes.readByToken(db, token);
}

export type QuoteFormOptions = {
	products: CatalogProduct[];
	validUntil: string;
	validityDays: number;
	vacationSeasons: VacationSeason[];
	canBookVacationSeason: boolean;
};

export async function getQuoteFormOptions(
	db: D1Database,
	actor: Actor | null
): Promise<QuoteFormOptions> {
	requireRole(actor, POLICIES.quotes);
	const [products, settings] = await Promise.all([
		listCatalogProducts(db, actor),
		readSettings(db, ['QUOTES_VALIDITY_DAYS', 'ORDERS_VACATION_SEASONS'])
	]);
	const validityDays = settings.QUOTES_VALIDITY_DAYS;
	return {
		products,
		validUntil: addDays(getTodaysDate(), validityDays),
		validityDays,
		vacationSeasons: settings.ORDERS_VACATION_SEASONS,
		canBookVacationSeason: holdsAnyRole(actor.roles, POLICIES.bookVacationSeason)
	};
}

const availabilitySchema = z.object({ event_date: z.iso.date() });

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

function expiresTooSoon(quote: QuoteInput, createdOn: string): Refusal | null {
	if (quote.valid_until >= createdOn) {
		return null;
	}
	return refusal('valid_until', 'No puede ser antes del día en que se hizo la cotización');
}

function ownColumns(quote: QuoteInput, discount: DiscountAttributes) {
	const attributes = {
		address_1: quote.address_1 ?? undefined,
		address_2: quote.address_2 ?? undefined,
		observations: quote.observations ?? undefined,
		...discount,
		transported_by: quote.transported_by,
		valid_until: quote.valid_until
	};
	return {
		event_date: quote.event_date,
		attributes: JSON.stringify(quoteAttributesSchema.parse(attributes))
	};
}

async function resolveColumns(db: D1Database, quote: QuoteInput, current: Quote | null) {
	const basis = { current, frozenItems: current?.items ?? [] };
	const resolved = await quotes.resolve(db, quote, { basis });
	if ('ok' in resolved) {
		return resolved;
	}
	const { columns, newClient, discount } = resolved;
	return { newClient, columns: { ...columns, ...ownColumns(quote, discount) } };
}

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

function editStateRefusal(quote: Pick<Quote, 'state'>): string | null {
	if ('CONVERTED' === quote.state) {
		return 'Esta cotización ya se convirtió en pedido: no se puede editar.';
	}
	return 'CANCELLED' === quote.state ? 'Esta cotización está cancelada: no se puede editar.' : null;
}

function editRefusal(actor: Actor, quote: Pick<Quote, 'state'>): string | null {
	return refusedFor(actor, POLICIES.quotes, editStateRefusal(quote));
}

function cancelStateRefusal(quote: Pick<Quote, 'id' | 'state'>): string | null {
	const refusals = {
		VALID: null,
		EXPIRED: `La cotización #${quote.id} está vencida: no se puede cancelar.`,
		CONVERTED: `La cotización #${quote.id} ya se convirtió en pedido: no se puede cancelar.`,
		CANCELLED: `La cotización #${quote.id} ya está cancelada.`
	};
	return refusals[quote.state];
}

function cancelRefusal(actor: Actor, quote: Pick<Quote, 'id' | 'state'>): string | null {
	return refusedFor(actor, POLICIES.quotes, cancelStateRefusal(quote));
}

function cancelledAttributes(attributes: string): string {
	return JSON.stringify(
		quoteAttributesSchema.parse({ ...JSON.parse(attributes), cancelled_at: nowInSeconds() })
	);
}

const cancelInputSchema = z.object({ id: quoteIdSchema });

export async function cancelQuote(
	db: D1Database,
	input: unknown,
	actor: Actor | null
): Promise<SaveResult<{ id: number }>> {
	requireRole(actor, POLICIES.quotes);
	const parsedInput = cancelInputSchema.safeParse(input);
	const row = parsedInput.success ? await quotes.findRow(db, parsedInput.data.id) : null;
	if (null === row) {
		return NOT_FOUND;
	}
	const quote = toQuote(row);
	const notCancellable = cancelRefusal(actor, quote);
	if (null !== notCancellable) {
		return messageRefusal(notCancellable);
	}
	await db.batch(
		auditedUpdate(db, {
			table: 'quotes',
			entityType: 'QUOTE',
			actor,
			id: quote.id,
			current: { attributes: row.attributes },
			changes: { attributes: cancelledAttributes(row.attributes) },
			jsonColumns: ['attributes'],
			action: 'CANCELLED'
		})
	);
	return { ok: true, id: quote.id };
}

type EditedQuote = { row: QuoteRow; document: Quote };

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

const listSchema = z.object({
	text: optional(searchTextSchema),
	from: optional(z.iso.date()),
	to: optional(z.iso.date()),
	...sortFields(['id', 'client', 'date', 'validUntil', 'status', 'total']),
	page: z.coerce.number().int().min(1).catch(1)
});

const STATE_RANK_SQL = `case when order_id is not null then 2
	when json_extract(attributes, '$.cancelled_at') is not null then 3
	when json_extract(attributes, '$.valid_until') < ? then 1 else 0 end`;

const LIST_SORTS = {
	columns: {
		id: 'id',
		client: "json_extract(client_attributes, '$.name') collate nocase",
		date: 'event_date',
		validUntil: "json_extract(attributes, '$.valid_until')",
		status: 'state_rank',
		total: 'quote_total'
	},
	latestFirst: 'id',
	idSql: 'id'
} as const;

export type QuoteFilters = z.output<typeof listSchema>;

export type QuoteSummary = {
	id: number;
	clientName: string;
	eventDate: string | null;
	validUntil: string;
	state: QuoteState;
	quoteTotal: number;
	isTransportPending: boolean;
	hasNotes: boolean;
};

export type QuotePage = {
	quotes: QuoteSummary[];
	total: number;
	pageCount: number;
	filters: QuoteFilters;
	hasRecords: boolean;
};

function listSearch({ text }: QuoteFilters) {
	const columns = {
		textSql: foldedSql("json_extract(client_attributes, '$.name')"),
		phoneSql: "json_extract(client_attributes, '$.phone')",
		whatsappSql: "json_extract(client_attributes, '$.whatsapp')"
	};
	return { text, clause: undefined === text ? null : searchClause(text, columns), idSql: 'id' };
}

function listClauses(filters: QuoteFilters): Clause[] {
	const from =
		undefined === filters.from ? null : { sql: 'event_date >= ?', params: [filters.from] };
	const to = undefined === filters.to ? null : { sql: 'event_date <= ?', params: [filters.to] };
	return [from, to].filter((clause) => null !== clause);
}

type SummaryRow = {
	id: number;
	client_name: string;
	event_date: string | null;
	valid_until: string;
	order_id: number | null;
	cancelled_at: number | null;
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
		state: getQuoteState(
			{ orderId: row.order_id, cancelledAt: row.cancelled_at, validUntil: row.valid_until },
			today
		),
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
	return { total: count?.total ?? 0, hasRecords: 0 < (count?.everyone ?? 0) };
}

export async function listQuotes(
	db: D1Database,
	input: unknown,
	actor: Actor | null
): Promise<QuotePage> {
	requireRole(actor, POLICIES.quotes);
	const today = getTodaysDate();
	const parsed = listSchema.parse(withThisWeek(input));
	const { where, params } = listWhere(listClauses(parsed), listSearch(parsed));
	const { total, hasRecords } = await countQuotes(db, { where, params });
	const { page, pageCount, offset } = paginate(total, parsed.page, PAGE_SIZE);
	const filters = { ...parsed, page };
	const { results } = await db
		.prepare(
			`select id, json_extract(client_attributes, '$.name') as client_name, event_date,
			json_extract(attributes, '$.valid_until') as valid_until, order_id,
			json_extract(attributes, '$.cancelled_at') as cancelled_at, quote_total, transport_cost,
			${hasNotesSql('QUOTE')} as has_notes, ${STATE_RANK_SQL} as state_rank
			from quotes where ${where} order by ${orderBySql(parsed, LIST_SORTS)} limit ? offset ?`
		)
		.bind(today, ...params, PAGE_SIZE, offset)
		.all<SummaryRow>();
	const quotes = results.map((row) => toSummary(row, today));
	return { quotes, total, pageCount, filters, hasRecords };
}

export type QuoteAllows = {
	edit: string | null;
	convert: string | null;
	cancel: string | null;
	clientLink: string | null;
};

function allowsFor(actor: Actor, quote: Quote): QuoteAllows {
	return {
		edit: editRefusal(actor, quote),
		convert: convertRefusal(actor, quote),
		cancel: cancelRefusal(actor, quote),
		clientLink: refusedFor(actor, POLICIES.quotes, null)
	};
}

export type QuoteDetail = Quote & {
	isClientBanned: boolean;
	inactiveProductIds: number[];
	allows: QuoteAllows;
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
	const [{ results }, notes, isClientBanned] = await Promise.all([
		db
			.prepare(
				'select id from products where active = 0 and id in (select value from json_each(?))'
			)
			.bind(JSON.stringify(quote.items.map((item) => item.product_id)))
			.all<{ id: number }>(),
		readNotes(db, { subject: 'QUOTE', id: quote.id }, actor),
		isBannedClient(db, quote.clientId)
	]);
	const inactiveProductIds = results.map((row) => row.id);
	return { ...quote, isClientBanned, inactiveProductIds, allows: allowsFor(actor, quote), notes };
}

export type QuoteTimelineEntry = {
	id: number;
	action: 'CREATED' | 'EDITED' | 'CONVERTED' | 'CANCELLED';
	orderId: number | null;
	actorUsername: string;
	createdAt: number;
};

export async function getQuoteTimeline(
	db: D1Database,
	id: unknown,
	actor: Actor | null
): Promise<QuoteTimelineEntry[] | null> {
	requireRole(actor, POLICIES.quotes);
	return quotes.readTimeline<QuoteTimelineEntry>(db, id);
}

const changeInputSchema = z.object({ quote: quoteIdSchema, event: quoteIdSchema });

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

export type QuoteDuplicate = {
	source: { kind: 'QUOTE' | 'ORDER'; id: number };
	draft: QuoteDraft;
	removed: string[];
	isClientBanned: boolean;
};

type CatalogPrice = { id: number; name: string; rental_price: number };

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

export async function freshDraft(
	db: D1Database,
	terms: QuoteDraft
): Promise<Pick<QuoteDuplicate, 'draft' | 'removed' | 'isClientBanned'>> {
	const productIds = terms.items.map((item) => item.product_id);
	const [prices, isClientBanned] = await Promise.all([
		readActivePrices(db, productIds),
		isBannedClient(db, terms.clientId)
	]);
	const { items, removed } = repriceLines(terms, prices);
	const draft = { ...terms, items, discount: copiedDiscount(terms, items) };
	return { draft, removed, isClientBanned };
}

function copiedDiscount(terms: QuoteDraft, items: OrderItem[]): number {
	if (null === terms.discountPercent) {
		return terms.discount;
	}
	const discount = { percent: terms.discountPercent };
	const pricing = { lines: items, rentalDays: terms.rentalDays, discount, transportCost: 0 };
	return calculateOrderTotals(pricing).discount;
}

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

export type QuoteConversion = {
	quote: Quote;
	client: ClientCandidate;
	methods: OrderMethods;
	holidayDates: string[];
	allows: Pick<QuoteAllows, 'convert'>;
};

function convertRefusal(actor: Actor, quote: Quote): string | null {
	return refusedFor(actor, POLICIES.orders, convertStateRefusal(quote));
}

function convertStateRefusal(quote: Quote): string | null {
	if ('CONVERTED' === quote.state) {
		return `La cotización #${quote.id} ya se convirtió en pedido.`;
	}
	if ('CANCELLED' === quote.state) {
		return `La cotización #${quote.id} está cancelada: no se puede convertir en pedido.`;
	}
	if ('EXPIRED' === quote.state) {
		return `La cotización #${quote.id} está vencida: edítala con una nueva fecha de vigencia para convertirla.`;
	}
	return null;
}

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

export async function getQuotePublicToken(
	db: D1Database,
	id: number,
	actor: Actor | null
): Promise<string | null> {
	requireRole(actor, POLICIES.quotes);
	return quotes.readPublicToken(db, id);
}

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
