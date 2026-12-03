// What a quote and an order share, as a priced document: the client's snapshot, the frozen lines,
// the money columns and the discount, the audited insert and edit, the timeline, an edit's diff and the client's
// link. Each table calls `pricedDocuments` once with its own config and adds its own columns and
// rules on top. The import runs one way, orders → quotes → here: nothing here imports either, and
// nothing here checks a role, which stays the first line of every service function.

import { z } from 'zod';
import { calculateOrderTotals, isOtherProduct, type PricedLine } from '$lib/orders';
import type { Actor } from '../actor';
import { auditedInsert, auditedUpdate, eventFieldsSchema, type Row } from '../audit';
import { createPublicToken, publicTokenSchema } from '../public-token';
import { invalid, refusal, type Refusal, type SaveResult } from '../result';
import {
	capitalizeName,
	generateDocumentId,
	INVALID_PHONE,
	newClientStatements,
	phoneSchema,
	whatsappSchema,
	type NewClient
} from './contacts';
import { INVALID_WHATSAPP } from '$lib/whatsapp';

const pesosSchema = z.number().int().min(0);
const textSchema = z.string().min(1);

// SQLite validates nothing: each JSON is checked on write and on read. A new key is a code change.
// The phone and the WhatsApp username are each null when not given, and both keys are required.
export const clientAttributesSchema = z.strictObject({
	name: textSchema,
	phone: textSchema.nullable(),
	whatsapp: textSchema.nullable()
});

// A catalog line's id is its product's; an other product's, negative, is numbered in its document.
const lineIdSchema = z
	.number()
	.int()
	.refine((id) => 0 !== id);

// Adding a product again goes to its line: each product appears once. Other products are each
// their own line, even under the same name, so each id appears once too.
function hasDistinctProducts(lines: { product_id: number }[]): boolean {
	return new Set(lines.map((line) => line.product_id)).size === lines.length;
}

const ONE_LINE_PER_PRODUCT = 'Ese producto ya está en otra línea: cambia su cantidad';
const AT_LEAST_ONE_LINE = 'Agrega al menos un producto';

const qtySchema = z.number('Escribe la cantidad').int().min(1, 'La cantidad es al menos 1');

// A $0 line is a courtesy, not a mistake.
const orderItemSchema = z.strictObject({
	product_id: lineIdSchema,
	name: textSchema, // frozen when the line is added
	qty: qtySchema,
	list_price: pesosSchema, // frozen when the line is added
	unit_price: pesosSchema,
	line_total: pesosSchema
});

export const orderItemsSchema = z
	.array(orderItemSchema)
	.min(1, AT_LEAST_ONE_LINE)
	.refine(hasDistinctProducts, ONE_LINE_PER_PRODUCT);

export type ClientAttributes = z.infer<typeof clientAttributesSchema>;
export type OrderItem = z.infer<typeof orderItemSchema>;

// «Descuento», in each table's `attributes`: its whole percentage of the items' total and the pesos
// it works out to, each left out at 0. A legacy discount, saved in pesos before percentages, has
// no `discount_percent`. A new key is a code change.
export const discountAttributesShape = {
	discount_percent: z.number().int().min(0).max(100).optional(),
	discount: pesosSchema.optional()
};

export type DiscountAttributes = z.infer<z.ZodObject<typeof discountAttributesShape>>;

/** A document's discount, read from its parsed `attributes`. */
export type DocumentDiscount = {
	/** In pesos. */
	discount: number;
	/** Null when there's none, or on a legacy discount. */
	discountPercent: number | null;
};

export function readDiscount(attributes: DiscountAttributes): DocumentDiscount {
	return {
		discount: attributes.discount ?? 0,
		discountPercent: attributes.discount_percent ?? null
	};
}

const DISCOUNT_PERCENT = 'Escribe el descuento como un porcentaje entero';

/** «Descuento» as the form posts it: a whole percentage; left out, none. */
export const discountInputSchema = z
	.number(DISCOUNT_PERCENT)
	.int(DISCOUNT_PERCENT)
	.min(0, 'No puede ser negativo')
	.max(100, 'Es máximo el 100 %')
	.default(0);

export function pesosInputSchema(message: string) {
	return z.number(message).int(message).min(0, 'No puede ser negativo').default(0);
}

export const blankable = z
	.string()
	.trim()
	.nullish()
	.transform((value) => value || null);

const MISSING_OTHER_PRODUCT_NAME = 'Escribe el nombre del producto';

// A catalog line's name is the catalog's; an other product's is typed, and required.
const lineInputSchema = z
	.strictObject({
		product_id: lineIdSchema,
		name: z.string(MISSING_OTHER_PRODUCT_NAME).trim().optional(),
		qty: qtySchema,
		unit_price: z.number('Escribe el precio').int().min(0, 'El precio no puede ser negativo')
	})
	.refine((line) => !isOtherProduct(line) || Boolean(line.name), {
		message: MISSING_OTHER_PRODUCT_NAME,
		path: ['name']
	});

type LineInput = z.output<typeof lineInputSchema>;

/** The lines as typed: the service fills each one's frozen name and list price. */
export const linesInputSchema = z
	.array(lineInputSchema)
	.min(1, AT_LEAST_ONE_LINE)
	.refine(hasDistinctProducts, ONE_LINE_PER_PRODUCT);

/** The «Cliente» fields an order and a quote share. */
export const clientInputShape = {
	// Null is «Cliente nuevo»: a contact made from the name, the phone and the username typed.
	client_id: z.number('Escoge el cliente').int().positive('Escoge el cliente').nullable(),
	// The document's own snapshot of the name: it may say more than the contact does.
	client_name: z
		.string('Escribe el nombre del cliente')
		.trim()
		.min(1, 'Escribe el nombre del cliente'),
	client_phone: z.string().optional(),
	client_whatsapp: z.string().optional()
};

type ClientInput = {
	client_id: number | null;
	client_name: string;
	client_phone?: string;
	client_whatsapp?: string;
};

// What an edit logs, read back through each column's schema.
export function jsonColumn<T extends z.ZodType>(schema: T) {
	return z
		.string()
		.transform((json): unknown => JSON.parse(json))
		.pipe(schema)
		.optional();
}

type ResolvedClient = { snapshot: ClientAttributes; newClient: NewClient | null };

// «Cliente nuevo» is made from the name typed, capitalized as Contactos › Nuevo saves it, and the
// phone and username typed, normalized: each optional, and refused only when typed and not valid.
// The document freezes the contact's name, so its printout matches Contactos.
function newClient(input: ClientInput): ResolvedClient | Refusal {
	const phone = phoneSchema.safeParse(input.client_phone);
	if (!phone.success) {
		return refusal('client_phone', INVALID_PHONE);
	}
	const whatsapp = whatsappSchema.safeParse(input.client_whatsapp);
	if (!whatsapp.success) {
		return refusal('client_whatsapp', INVALID_WHATSAPP);
	}
	const contact = { phone: phone.data, whatsapp: whatsapp.data };
	const fullName = capitalizeName(input.client_name);
	const client = { ...contact, fullName, documentId: generateDocumentId() };
	return { snapshot: { name: fullName, ...contact }, newClient: client };
}

// The document keeps the name typed and the phone and username it was taken with: renaming the
// contact, or changing either, later changes nothing. Picking a contact takes its values, never
// the typed ones. No existing contact is ever written from here.
async function resolveClient(
	db: D1Database,
	input: ClientInput,
	current: { clientId: number; client: ClientAttributes } | null
): Promise<ResolvedClient | Refusal> {
	if (null === input.client_id) {
		return newClient(input);
	}
	if (input.client_id === current?.clientId) {
		return { snapshot: { ...current.client, name: input.client_name }, newClient: null };
	}
	const contact = await db
		.prepare('select phone, whatsapp from contacts where id = ?')
		.bind(input.client_id)
		.first<{ phone: string | null; whatsapp: string | null }>();
	if (null === contact) {
		return refusal('client_id', 'Ese cliente no existe');
	}
	return { snapshot: { name: input.client_name, ...contact }, newClient: null };
}

type FrozenLine = { name: string; list_price: number };

// A new line takes the catalog's name and price; an inactive product can't be added. An other
// product is never looked up: its name and price are the ones typed.
async function readCatalog(db: D1Database, productIds: number[]): Promise<Map<number, FrozenLine>> {
	if (0 === productIds.length) {
		return new Map();
	}
	const { results } = await db
		.prepare(
			`select id, name, rental_price as list_price from products
			where active = 1 and id in (select value from json_each(?))`
		)
		.bind(JSON.stringify(productIds))
		.all<FrozenLine & { id: number }>();
	return new Map(results.map(({ id, ...frozen }) => [id, frozen]));
}

// A line already on the document keeps the name and price it froze with: the product may have been
// renamed, repriced or deactivated since.
async function freezeLines(
	db: D1Database,
	lines: LineInput[],
	currentItems: OrderItem[]
): Promise<Map<number, FrozenLine>> {
	const frozen = new Map(
		currentItems.map((item) => [item.product_id, { name: item.name, list_price: item.list_price }])
	);
	const added = lines
		.filter((line) => !isOtherProduct(line))
		.map((line) => line.product_id)
		.filter((id) => !frozen.has(id));
	return new Map([...frozen, ...(await readCatalog(db, added))]);
}

// An other product freezes nothing: its list price is what it's charged.
function typedLine(line: LineInput): FrozenLine {
	return { name: line.name ?? '', list_price: line.unit_price };
}

type LinesToResolve = { field: string; lines: LineInput[]; rentalDays: number };

/** The lines to store, frozen, or why not; `field` names them in the refusal. */
async function resolveItems(
	db: D1Database,
	{ field, lines, rentalDays }: LinesToResolve,
	currentItems: OrderItem[]
): Promise<OrderItem[] | Refusal> {
	const frozen = await freezeLines(db, lines, currentItems);
	const isUnknownProduct = (line: LineInput) =>
		!isOtherProduct(line) && !frozen.has(line.product_id);
	const missing = lines.findIndex(isUnknownProduct);
	if (-1 !== missing) {
		return refusal(`${field}.${missing}.product_id`, 'Ese producto no existe o está inactivo');
	}
	const items = lines.map((line) => {
		const { name, list_price } = isOtherProduct(line)
			? typedLine(line)
			: (frozen.get(line.product_id) as FrozenLine);
		const { product_id, qty, unit_price } = line;
		return { product_id, name, qty, list_price, unit_price };
	});
	return withLineTotals(items, rentalDays);
}

/** Each line with its `line_total`, by the one formula. */
export function withLineTotals<Line extends PricedLine>(lines: Line[], rentalDays: number) {
	const pricing = { lines, rentalDays, discount: { percent: 0 }, transportCost: 0 };
	const { lineTotals } = calculateOrderTotals(pricing);
	return lines.map((line, index) => ({ ...line, line_total: lineTotals[index] }));
}

/** The client's write, as a document's statements take it: its values, its id's subquery, its contact. */
export type ClientWrite = ReturnType<typeof clientWrite>;

// «Cliente nuevo»'s contact goes first in the document's batch, and the document finds its id by
// the new contact's document: never `last_insert_rowid()`, which its own event already relies on.
function clientWrite<Values extends Row & { client_id: number | null }>(
	db: D1Database,
	actor: Actor,
	{ columns, newClient }: { columns: Values; newClient: NewClient | null }
) {
	const { client_id: clientId, ...values } = columns;
	if (null === newClient) {
		return { values: { ...values, client_id: clientId }, computed: {}, clientStatements: [] };
	}
	const computed = {
		client_id: {
			sql: 'select id from contacts where document_id = ?',
			params: [newClient.documentId]
		}
	};
	return { values, computed, clientStatements: newClientStatements(db, actor, newClient) };
}

/**
 * A line as the client's paper prints it: never the list price, nor the product's id. An other
 * product is charged once, not per rental day.
 */
export type PublicLine = Pick<OrderItem, 'name' | 'qty' | 'unit_price' | 'line_total'> & {
	isChargedOnce: boolean;
};

export function toPublicLine(item: OrderItem): PublicLine {
	return {
		name: item.name,
		qty: item.qty,
		unit_price: item.unit_price,
		line_total: item.line_total,
		isChargedOnce: isOtherProduct(item)
	};
}

type JsonColumn<T extends z.ZodType> = ReturnType<typeof jsonColumn<T>>;

// The edit diff's fields every document has: the client, shown as its name, and the lines.
type SharedEditedShape<Lines extends string> = {
	client_attributes: JsonColumn<typeof clientAttributesSchema>;
} & { [Column in Lines]: JsonColumn<typeof orderItemsSchema> };

/** An `EDITED` event's fields, read back through the shared columns' schemas and the table's own. */
export type EditedFieldsOf<Lines extends string, Fields extends z.ZodRawShape> = z.infer<
	z.ZodObject<Fields & SharedEditedShape<Lines>>
>;

/** The money and client columns every priced document stores; each table adds its own. */
export type SharedColumns<Lines extends string, Total extends string> = {
	client_id: number | null; // null until «Cliente nuevo»'s contact exists, in the same batch
	client_attributes: string;
	rental_days: number;
	items_total: number;
	transport_cost: number | null;
	// The lines and the total are each table's own column.
} & { [Column in Lines]: string } & { [Column in Total]: number };

/** What the shared columns are worked out from: the client, the lines, the days and the money. */
export type PricedInput<Lines extends string> = ClientInput & {
	rental_days: number;
	discount_percent: number;
	transport_cost: number | null;
} & { [Column in Lines]: LineInput[] };

/**
 * What a document is resolved against: `current`, the document being edited, whose client keeps
 * its snapshot, and `frozenItems`, the lines that keep their name and list price.
 */
export type Basis = {
	current: { clientId: number; client: ClientAttributes } | null;
	frozenItems: OrderItem[];
};

/** The columns to store and «Cliente nuevo»'s contact, if any. */
export type Resolved<Columns> = { columns: Columns; newClient: NewClient | null };

/** The shared columns, and the discount each table stores in its own `attributes`. */
export type ResolvedShared<Lines extends string, Total extends string> = Resolved<
	SharedColumns<Lines, Total>
> & { discount: DiscountAttributes };

/** The new row's id, read inside the same batch by its client link's key. */
export type IdQuery = { sql: string; params: [string] };

type NewDocument = Resolved<Row & { client_id: number | null }> & {
	/** Columns beyond the resolved ones, logged with them, as an order's `status`. */
	extra?: Row;
	/** Statements after the row, in the same batch, that need its id. */
	followUps?: (idQuery: IdQuery) => D1PreparedStatement[];
};

type PreparedEdit = Resolved<Row & { client_id: number | null }> & {
	/** Statements after the row's, in the same batch, built from the client's write. */
	followUps?: (client: ClientWrite) => D1PreparedStatement[];
};

type EditedDocument<DocumentRow, Document> = { row: DocumentRow; document: Document };

type Edit<Input, DocumentRow, Document> = {
	inputSchema: z.ZodType<Input>;
	/** The table's own checks, then its columns: a refusal stops the edit before anything is written. */
	prepare: (
		input: Input,
		current: EditedDocument<DocumentRow, Document>
	) => Promise<PreparedEdit | Refusal>;
};

/** One timeline row's own columns; `timelineColumns` adds the table's. */
export type TimelineBase = { id: number; action: string; actorUsername: string; createdAt: number };

export type PricedDocumentConfig<
	DocumentRow extends Row & { id: number },
	Document,
	Lines extends string,
	Total extends string,
	Fields extends z.ZodRawShape
> = {
	table: 'orders' | 'quotes';
	entityType: 'ORDER' | 'QUOTE';
	linesColumn: Lines;
	totalColumn: Total;
	/** `select … from <table>`: every column the mapping reads. */
	select: string;
	toDocument: (row: DocumentRow) => Document;
	/** An edit of a document that doesn't exist: «Esa cotización no existe». */
	notFound: Refusal;
	/** The table's own fields in the edit diff, beyond the client and the lines. */
	editedFields: Fields;
	/** Each timeline row's extra columns, by name, as SQL over `events`. */
	timelineColumns: Record<string, string>;
};

const documentIdSchema = z.coerce.number().int().positive();
const editIdSchema = z.object({ id: documentIdSchema });

type Reader<DocumentRow, Document> = {
	select: string;
	toDocument: (row: DocumentRow) => Document;
};

async function findRow<DocumentRow>(
	db: D1Database,
	{ select, id }: { select: string; id: unknown }
): Promise<DocumentRow | null> {
	const parsedId = documentIdSchema.safeParse(id);
	if (!parsedId.success) {
		return null;
	}
	return db.prepare(`${select} where id = ?`).bind(parsedId.data).first<DocumentRow>();
}

async function readDocument<DocumentRow, Document>(
	db: D1Database,
	{ select, toDocument }: Reader<DocumentRow, Document>,
	id: unknown
): Promise<Document | null> {
	const row = await findRow<DocumentRow>(db, { select, id });
	return null === row ? null : toDocument(row);
}

async function readByToken<DocumentRow, Document>(
	db: D1Database,
	{ select, toDocument }: Reader<DocumentRow, Document>,
	token: unknown
): Promise<Document | null> {
	const parsed = publicTokenSchema.safeParse(token);
	if (!parsed.success) {
		return null;
	}
	const row = await db
		.prepare(`${select} where public_token = ?`)
		.bind(parsed.data)
		.first<DocumentRow>();
	return null === row ? null : toDocument(row);
}

type Columns<Lines extends string, Total extends string> = {
	linesColumn: Lines;
	totalColumn: Total;
};

// Through the schemas, so the JSON always has the same keys in the same order: an edit that
// changes nothing produces the same text and logs nothing. A null transport is «por acordar»,
// worked out as 0. Every save works the discount's pesos out again from its percentage, so they
// follow the lines and the days; a legacy discount's pesos give way to the percentage posted.
function sharedColumns<Lines extends string, Total extends string>(
	{ linesColumn, totalColumn }: Columns<Lines, Total>,
	input: PricedInput<Lines>,
	{ client, items }: { client: ClientAttributes; items: OrderItem[] }
): Omit<ResolvedShared<Lines, Total>, 'newClient'> {
	const percent = input.discount_percent;
	const { itemsTotal, discount, orderTotal } = calculateOrderTotals({
		lines: input[linesColumn],
		rentalDays: input.rental_days,
		discount: { percent },
		transportCost: input.transport_cost ?? 0
	});
	const columns = {
		client_id: input.client_id,
		client_attributes: JSON.stringify(clientAttributesSchema.parse(client)),
		[linesColumn]: JSON.stringify(orderItemsSchema.parse(items)),
		rental_days: input.rental_days,
		items_total: itemsTotal,
		transport_cost: input.transport_cost,
		[totalColumn]: orderTotal
	} as SharedColumns<Lines, Total>;
	return { columns, discount: discountAttributes(percent, discount) };
}

function discountAttributes(percent: number, pesos: number): DiscountAttributes {
	return {
		discount_percent: 0 === percent ? undefined : percent,
		discount: 0 === pesos ? undefined : pesos
	};
}

/** A table's own resolution, run between the client's and the lines', so its refusal wins over the lines'. */
export type OwnResolution<Own> = () => Promise<Own | Refusal>;

type Resolution<Lines extends string, Own> = {
	input: PricedInput<Lines>;
	basis: Basis;
	own: OwnResolution<Own>;
};

async function resolve<Lines extends string, Total extends string, Own>(
	db: D1Database,
	config: Columns<Lines, Total>,
	{ input, basis, own }: Resolution<Lines, Own>
): Promise<(ResolvedShared<Lines, Total> & { own: Own }) | Refusal> {
	const client = await resolveClient(db, input, basis.current);
	if (isRefusal(client)) {
		return client;
	}
	const ownResolved = await own();
	if (isRefusal(ownResolved)) {
		return ownResolved;
	}
	const { linesColumn: field } = config;
	const lines = { field, lines: input[field], rentalDays: input.rental_days };
	const items = await resolveItems(db, lines, basis.frozenItems);
	if (isRefusal(items)) {
		return items;
	}
	const shared = sharedColumns(config, input, { client: client.snapshot, items });
	return { ...shared, newClient: client.newClient, own: ownResolved };
}

function isRefusal(value: unknown): value is Refusal {
	return 'object' === typeof value && null !== value && 'ok' in value && false === value.ok;
}

const nothingOwn: OwnResolution<null> = async () => null;

type Table = { table: string; entityType: string };

async function insert(
	db: D1Database,
	{ table, entityType }: Table,
	{ actor, document }: { actor: Actor; document: NewDocument }
): Promise<number> {
	const { columns, newClient, extra = {}, followUps = () => [] } = document;
	const { values, computed, clientStatements } = clientWrite(db, actor, { columns, newClient });
	const publicToken = createPublicToken();
	const statements = auditedInsert(db, {
		table,
		entityType,
		actor,
		values: { ...values, ...extra },
		unlogged: { public_token: publicToken },
		computed
	});
	const idQuery: IdQuery = {
		sql: `select id from ${table} where public_token = ?`,
		params: [publicToken]
	};
	const results = await db.batch([...clientStatements, ...statements, ...followUps(idQuery)]);
	return results[clientStatements.length].meta.last_row_id;
}

type Write<DocumentRow extends Row & { id: number }> = {
	actor: Actor;
	row: DocumentRow;
	prepared: PreparedEdit;
};

// The batch runs only when the row changed: a save that changes nothing writes and logs nothing.
async function writeEdit<DocumentRow extends Row & { id: number }>(
	db: D1Database,
	{ table, entityType }: Table,
	{ actor, row, prepared }: Write<DocumentRow>
): Promise<void> {
	const client = clientWrite(db, actor, prepared);
	const statements = auditedUpdate(db, {
		table,
		entityType,
		actor,
		id: row.id,
		current: row,
		changes: client.values,
		computed: client.computed
	});
	if (0 < statements.length) {
		const followUps = prepared.followUps?.(client) ?? [];
		await db.batch([...client.clientStatements, ...statements, ...followUps]);
	}
}

type Update<Input, DocumentRow, Document> = {
	input: unknown;
	actor: Actor;
	edit: Edit<Input, DocumentRow, Document>;
};

async function update<Input, DocumentRow extends Row & { id: number }, Document>(
	db: D1Database,
	config: Table & Reader<DocumentRow, Document> & { notFound: Refusal },
	{ input, actor, edit }: Update<Input, DocumentRow, Document>
): Promise<SaveResult<{ id: number }>> {
	const parsedId = editIdSchema.safeParse(input);
	const parsed = edit.inputSchema.safeParse(input);
	if (!parsedId.success) {
		return invalid(parsedId.error);
	}
	if (!parsed.success) {
		return invalid(parsed.error);
	}
	const row = await findRow<DocumentRow>(db, { select: config.select, id: parsedId.data.id });
	if (null === row) {
		return config.notFound;
	}
	const prepared = await edit.prepare(parsed.data, { row, document: config.toDocument(row) });
	if ('ok' in prepared) {
		return prepared;
	}
	await writeEdit(db, config, { actor, row, prepared });
	return { ok: true, id: row.id };
}

type Timeline = { select: string; entityType: string; timelineColumns: Record<string, string> };

async function readTimeline<Entry extends TimelineBase>(
	db: D1Database,
	{ select, entityType, timelineColumns }: Timeline,
	id: unknown
): Promise<Entry[] | null> {
	const row = await findRow<{ id: number }>(db, { select, id });
	if (null === row) {
		return null;
	}
	const columns = [
		'id',
		'action',
		...Object.entries(timelineColumns).map(([name, sql]) => `${sql} as ${name}`),
		'actor_username as actorUsername',
		'created_at as createdAt'
	];
	const { results } = await db
		.prepare(
			`select ${columns.join(', ')} from events
			where entity_type = ? and entity_id = ? order by created_at desc, id desc`
		)
		.bind(entityType, row.id)
		.all<Entry>();
	return results;
}

type EventKey = { documentId: number; eventId: number };

type EditReader<Fields> = { entityType: string; toEditedFields: (json: string | null) => Fields };

async function readEdit<Fields>(
	db: D1Database,
	{ entityType, toEditedFields }: EditReader<Fields>,
	{ documentId, eventId }: EventKey
): Promise<{ before: Fields; after: Fields } | null> {
	const row = await db
		.prepare(
			`select before, after from events
			where id = ? and entity_type = ? and entity_id = ? and action = 'EDITED'`
		)
		.bind(eventId, entityType, documentId)
		.first<{ before: string | null; after: string | null }>();
	return null === row
		? null
		: { before: toEditedFields(row.before), after: toEditedFields(row.after) };
}

function editedFieldsReader<Lines extends string, Fields extends z.ZodRawShape>(
	linesColumn: Lines,
	editedFields: Fields
) {
	const schema = z.object({
		...editedFields,
		client_attributes: jsonColumn(clientAttributesSchema),
		[linesColumn]: jsonColumn(orderItemsSchema)
	}) as unknown as z.ZodObject<Fields & SharedEditedShape<Lines>>;
	return (json: string | null): EditedFieldsOf<Lines, Fields> =>
		schema.parse(eventFieldsSchema.parse(JSON.parse(json ?? '{}')));
}

async function readPublicToken(db: D1Database, table: string, id: number) {
	const row = await db
		.prepare(`select public_token from ${table} where id = ?`)
		.bind(id)
		.first<{ public_token: string }>();
	return row?.public_token ?? null;
}

/** The operations a priced document's table runs on: one call per table, at module level. */
export function pricedDocuments<
	DocumentRow extends Row & { id: number },
	Document,
	Lines extends string,
	Total extends string,
	Fields extends z.ZodRawShape
>(config: PricedDocumentConfig<DocumentRow, Document, Lines, Total, Fields>) {
	const toEditedFields = editedFieldsReader(config.linesColumn, config.editedFields);
	return {
		/** The row, for a table's own statements over it; null when there's no such document. */
		findRow: (db: D1Database, id: unknown) =>
			findRow<DocumentRow>(db, { select: config.select, id }),
		/** The document, or null when there's no such one. */
		read: (db: D1Database, id: unknown) => readDocument(db, config, id),
		/** The document a client link names, with no actor: the caller decides what the client sees. */
		readByToken: (db: D1Database, token: unknown) => readByToken(db, config, token),
		/**
		 * The shared columns for `input` and its discount, for the table's `attributes`, or why it
		 * can't be saved: the client's refusal first, then
		 * `own`'s (the table's own resolution, its result returned as `own`), then the lines'.
		 */
		resolve: <Own = null>(
			db: D1Database,
			input: PricedInput<Lines>,
			{ basis, own }: { basis: Basis; own?: OwnResolution<Own> }
		) => resolve(db, config, { input, basis, own: own ?? (nothingOwn as OwnResolution<Own>) }),
		/**
		 * A new document, in one batch: «Cliente nuevo» first, then the row and its CREATED event, then
		 * the follow-ups. The client link's key is set once here and stays out of events, which every
		 * role's timeline reads. Returns the new id.
		 */
		insert: (db: D1Database, actor: Actor, document: NewDocument) =>
			insert(db, config, { actor, document }),
		/**
		 * The whole form over a document: the id's failure first, then the input's, then a missing
		 * document, then the table's checks, then the write.
		 */
		update: <Input>(db: D1Database, write: Update<Input, DocumentRow, Document>) =>
			update(db, config, write),
		/** The document's events, newest first, with the table's columns. Null: no such document. */
		readTimeline: <Entry extends TimelineBase>(db: D1Database, id: unknown) =>
			readTimeline<Entry>(db, config, id),
		/** An `EDITED` event of that document, its fields read back. Null for any other event. */
		readEdit: (db: D1Database, key: EventKey) =>
			readEdit(db, { entityType: config.entityType, toEditedFields }, key),
		/** The client link's key, for «Copiar enlace del cliente». Null: no such document. */
		readPublicToken: (db: D1Database, id: number) => readPublicToken(db, config.table, id)
	};
}
