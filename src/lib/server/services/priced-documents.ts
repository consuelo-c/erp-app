import { z } from 'zod';
import { calculateOrderTotals, isOtherProduct, type PricedLine } from '#lib/orders.ts';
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
import { INVALID_WHATSAPP } from '#lib/whatsapp.ts';

const pesosSchema = z.number().int().min(0);
const textSchema = z.string().min(1);

export const clientAttributesSchema = z.strictObject({
	name: textSchema,
	phone: textSchema.nullable(),
	whatsapp: textSchema.nullable()
});

const lineIdSchema = z
	.number()
	.int()
	.refine((id) => 0 !== id);

function hasDistinctProducts(lines: { product_id: number }[]): boolean {
	return new Set(lines.map((line) => line.product_id)).size === lines.length;
}

const ONE_LINE_PER_PRODUCT = 'Ese producto ya está en otra línea: cambia su cantidad';
const AT_LEAST_ONE_LINE = 'Agrega al menos un producto';

const qtySchema = z.number('Escribe la cantidad').int().min(1, 'La cantidad es al menos 1');

const orderItemSchema = z.strictObject({
	product_id: lineIdSchema,
	name: textSchema,
	qty: qtySchema,
	list_price: pesosSchema,
	unit_price: pesosSchema,
	line_total: pesosSchema
});

export const orderItemsSchema = z
	.array(orderItemSchema)
	.min(1, AT_LEAST_ONE_LINE)
	.refine(hasDistinctProducts, ONE_LINE_PER_PRODUCT);

export type ClientAttributes = z.infer<typeof clientAttributesSchema>;
export type OrderItem = z.infer<typeof orderItemSchema>;

export const discountAttributesShape = {
	discount_percent: z.number().int().min(0).max(100).optional(),
	discount: pesosSchema.optional()
};

export type DiscountAttributes = z.infer<z.ZodObject<typeof discountAttributesShape>>;

export type DocumentDiscount = {
	discount: number;
	discountPercent: number | null;
};

export function readDiscount(attributes: DiscountAttributes): DocumentDiscount {
	return {
		discount: attributes.discount ?? 0,
		discountPercent: attributes.discount_percent ?? null
	};
}

const DISCOUNT_PERCENT = 'Escribe el descuento como un porcentaje entero';

export const discountInputSchema = z
	.number(DISCOUNT_PERCENT)
	.int(DISCOUNT_PERCENT)
	.min(0, 'No puede ser negativo')
	.max(100, 'Es máximo el 100 %')
	.default(0);

export function pesosInputSchema(blank: string, notWhole: string) {
	return z.number(blank).int(notWhole).min(0, 'No puede ser negativo');
}

export const blankable = z
	.string()
	.trim()
	.nullish()
	.transform((value) => value || null);

const MISSING_OTHER_PRODUCT_NAME = 'Escribe el nombre del producto';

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

export const linesInputSchema = z
	.array(lineInputSchema)
	.min(1, AT_LEAST_ONE_LINE)
	.refine(hasDistinctProducts, ONE_LINE_PER_PRODUCT);

export const clientInputShape = {
	client_id: z.number('Escoge el cliente').int().positive('Escoge el cliente').nullable(),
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

export function jsonColumn<T extends z.ZodType>(schema: T) {
	return z
		.string()
		.transform((json): unknown => JSON.parse(json))
		.pipe(schema)
		.optional();
}

type ResolvedClient = { snapshot: ClientAttributes; newClient: NewClient | null };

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

function typedLine(line: LineInput): FrozenLine {
	return { name: line.name ?? '', list_price: line.unit_price };
}

type LinesToResolve = { field: string; lines: LineInput[]; rentalDays: number };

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

export function withLineTotals<Line extends PricedLine>(lines: Line[], rentalDays: number) {
	const pricing = { lines, rentalDays, discount: { percent: 0 }, transportCost: 0 };
	const { lineTotals } = calculateOrderTotals(pricing);
	return lines.map((line, index) => ({ ...line, line_total: lineTotals[index] }));
}

export type ClientWrite = ReturnType<typeof clientWrite>;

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

type SharedEditedShape<Lines extends string> = {
	client_attributes: JsonColumn<typeof clientAttributesSchema>;
} & { [Column in Lines]: JsonColumn<typeof orderItemsSchema> };

export type EditedFieldsOf<Lines extends string, Fields extends z.ZodRawShape> = z.infer<
	z.ZodObject<Fields & SharedEditedShape<Lines>>
>;

export type SharedColumns<Lines extends string, Total extends string> = {
	client_id: number | null;
	client_attributes: string;
	rental_days: number;
	items_total: number;
	transport_cost: number | null;
} & { [Column in Lines]: string } & { [Column in Total]: number };

export type PricedInput<Lines extends string> = ClientInput & {
	rental_days: number;
	discount_percent: number;
	transport_cost: number | null;
} & { [Column in Lines]: LineInput[] };

export type Basis = {
	current: { clientId: number; client: ClientAttributes } | null;
	frozenItems: OrderItem[];
};

export type Resolved<Columns> = { columns: Columns; newClient: NewClient | null };

export type ResolvedShared<Lines extends string, Total extends string> = Resolved<
	SharedColumns<Lines, Total>
> & { discount: DiscountAttributes };

export type IdQuery = { sql: string; params: [string] };

type NewDocument = Resolved<Row & { client_id: number | null }> & {
	extra?: Row;
	followUps?: (idQuery: IdQuery) => D1PreparedStatement[];
};

type PreparedEdit = Resolved<Row & { client_id: number | null }> & {
	followUps?: (client: ClientWrite) => D1PreparedStatement[];
};

type EditedDocument<DocumentRow, Document> = { row: DocumentRow; document: Document };

type Edit<Input, DocumentRow, Document> = {
	inputSchema: z.ZodType<Input>;
	invalid?: (error: z.ZodError, current: EditedDocument<DocumentRow, Document>) => Refusal;
	prepare: (
		input: Input,
		current: EditedDocument<DocumentRow, Document>
	) => Promise<PreparedEdit | Refusal>;
};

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
	select: string;
	toDocument: (row: DocumentRow) => Document;
	notFound: Refusal;
	editedFields: Fields;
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

function refuseInvalid<Input, DocumentRow, Document>(
	edit: Edit<Input, DocumentRow, Document>,
	{ error, current }: { error: z.ZodError; current: EditedDocument<DocumentRow, Document> }
): Refusal {
	return edit.invalid?.(error, current) ?? invalid(error);
}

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
	if (!parsed.success && undefined === edit.invalid) {
		return invalid(parsed.error);
	}
	const row = await findRow<DocumentRow>(db, { select: config.select, id: parsedId.data.id });
	if (null === row) {
		return config.notFound;
	}
	const current = { row, document: config.toDocument(row) };
	if (!parsed.success) {
		return refuseInvalid(edit, { error: parsed.error, current });
	}
	const prepared = await edit.prepare(parsed.data, current);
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
			where id = ? and entity_type = ? and entity_id = ? and action in ('EDITED', 'RESCHEDULED')`
		)
		.bind(eventId, entityType, documentId)
		.first<{ before: string | null; after: string | null }>();
	return null === row
		? null
		: { before: toEditedFields(row.before), after: toEditedFields(row.after) };
}

async function readEdits<Fields>(
	db: D1Database,
	{ entityType, toEditedFields }: EditReader<Fields>,
	documentId: number
): Promise<Map<number, { before: Fields; after: Fields }>> {
	const { results } = await db
		.prepare(
			`select id, before, after from events
			where entity_type = ? and entity_id = ? and action in ('EDITED', 'RESCHEDULED')`
		)
		.bind(entityType, documentId)
		.all<{ id: number; before: string | null; after: string | null }>();
	return new Map(
		results.map(({ id, before, after }) => [
			id,
			{ before: toEditedFields(before), after: toEditedFields(after) }
		])
	);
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

export function pricedDocuments<
	DocumentRow extends Row & { id: number },
	Document,
	Lines extends string,
	Total extends string,
	Fields extends z.ZodRawShape
>(config: PricedDocumentConfig<DocumentRow, Document, Lines, Total, Fields>) {
	const toEditedFields = editedFieldsReader(config.linesColumn, config.editedFields);
	const editReader = { entityType: config.entityType, toEditedFields };
	return {
		findRow: (db: D1Database, id: unknown) =>
			findRow<DocumentRow>(db, { select: config.select, id }),
		read: (db: D1Database, id: unknown) => readDocument(db, config, id),
		readByToken: (db: D1Database, token: unknown) => readByToken(db, config, token),
		resolve: <Own = null>(
			db: D1Database,
			input: PricedInput<Lines>,
			{ basis, own }: { basis: Basis; own?: OwnResolution<Own> }
		) => resolve(db, config, { input, basis, own: own ?? (nothingOwn as OwnResolution<Own>) }),
		insert: (db: D1Database, actor: Actor, document: NewDocument) =>
			insert(db, config, { actor, document }),
		update: <Input>(db: D1Database, write: Update<Input, DocumentRow, Document>) =>
			update(db, config, write),
		readTimeline: <Entry extends TimelineBase>(db: D1Database, id: unknown) =>
			readTimeline<Entry>(db, config, id),
		readEdit: (db: D1Database, key: EventKey) => readEdit(db, editReader, key),
		readEdits: (db: D1Database, documentId: number) => readEdits(db, editReader, documentId),
		readPublicToken: (db: D1Database, id: number) => readPublicToken(db, config.table, id)
	};
}
