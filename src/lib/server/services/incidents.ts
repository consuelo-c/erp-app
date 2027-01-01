import { z } from 'zod';
import {
	INCIDENT_OUTCOMES,
	isSubtracting,
	RESPONSIBLE_PARTIES,
	type IncidentOutcome,
	type ResponsibleParty
} from '#lib/incident-outcomes.ts';
import { incidentRefusal } from '#lib/orders.ts';
import { POLICIES } from '#lib/roles.ts';
import { hasAnyRole, requireRole, type Actor } from '../actor';
import { auditedInsert, auditedUpdate, nowInSeconds } from '../audit';
import {
	fieldsRefusal,
	invalid,
	messageRefusal,
	refusal,
	type Refusal,
	type SaveResult
} from '../result';
import { CANCELLED_FROM_SQL, type OrderStatus } from './orders';
import { orderItemsSchema } from './priced-documents';
import { adjustStock, hasStockBeenFixedSince } from './stock';

export const INCIDENT_STATUSES = ['ACTIVE', 'REVERSED'] as const;

export type IncidentStatus = (typeof INCIDENT_STATUSES)[number];

const idSchema = z.number().int().positive();
const qtySchema = z.number('Escribe la cantidad').int().min(1, 'La cantidad es al menos 1');
const outcomeSchema = z.enum(INCIDENT_OUTCOMES, 'Escoge qué pasó con el producto');
const responsibleSchema = z.enum(RESPONSIBLE_PARTIES, 'Escoge el responsable');

const storedItemsSchema = z.array(
	z.strictObject({
		product_id: idSchema,
		name: z.string().min(1),
		qty: qtySchema,
		outcome: outcomeSchema,
		responsible: responsibleSchema.optional(),
		reported_at: z.number().int().optional(),
		reported_by: z.string().optional()
	})
);

export type IncidentItem = {
	product_id: number;
	name: string;
	qty: number;
	outcome: IncidentOutcome;
	responsible: ResponsibleParty;
	reported_at: number;
	reported_by: string;
};

const saveSchema = z.object({
	order_id: z.coerce.number().int().positive(),
	incident_description: z.string('Describe qué pasó').trim(),
	items: z.array(
		z.strictObject({
			product_id: idSchema,
			qty: qtySchema,
			outcome: outcomeSchema,
			responsible: responsibleSchema.default('UNDETERMINED')
		})
	)
});

type SaveInput = z.infer<typeof saveSchema>;
type PostedItem = SaveInput['items'][number];
type NamedItem = PostedItem & { name: string };

const ONE_ROW_PER_KIND = 'Ese producto ya tiene ese resultado y responsable: cambia su cantidad';
const DESCRIBE = 'Describe qué pasó';

type IncidentRow = {
	id: number;
	order_id: number;
	incident_items: string;
	incident_description: string;
	responsible_party: ResponsibleParty;
	status: IncidentStatus;
	reversal_reason: string | null;
	reversed_by: string | null;
	reversed_at: number | null;
	created_at: number;
	created_by: string;
};

function readItems(row: IncidentRow): IncidentItem[] {
	return storedItemsSchema.parse(JSON.parse(row.incident_items)).map((item) => ({
		...item,
		responsible: item.responsible ?? row.responsible_party,
		reported_at: item.reported_at ?? row.created_at,
		reported_by: item.reported_by ?? row.created_by
	}));
}

function isLocked(item: { responsible: ResponsibleParty }): boolean {
	return 'UNDETERMINED' !== item.responsible;
}

function hasIncidentStatement(db: D1Database, orderId: number): D1PreparedStatement {
	return db
		.prepare(
			"update orders set has_incident = exists (select 1 from incidents where order_id = ? and status = 'ACTIVE' and json_array_length(incident_items) > 0) where id = ?"
		)
		.bind(orderId, orderId);
}

function adjustments(items: NamedItem[] | IncidentItem[], sign: -1 | 1): Map<number, number> {
	const totals = new Map<number, number>();
	for (const item of items.filter((each) => isSubtracting(each.outcome))) {
		totals.set(item.product_id, (totals.get(item.product_id) ?? 0) + sign * item.qty);
	}
	return totals;
}

function stockDifference(
	before: IncidentItem[],
	after: NamedItem[] | IncidentItem[]
): Map<number, number> {
	const totals = adjustments(before, 1);
	for (const [productId, qty] of adjustments(after, -1)) {
		totals.set(productId, (totals.get(productId) ?? 0) + qty);
	}
	return new Map([...totals].filter(([, qty]) => 0 !== qty));
}

async function inventoryStatements(
	db: D1Database,
	actor: Actor,
	totals: Map<number, number>
): Promise<D1PreparedStatement[]> {
	const writes = await Promise.all(
		[...totals].map(([productId, delta]) => adjustStock(db, actor, { productId, delta }))
	);
	return writes.flat();
}

type ReportedOrder = {
	status: OrderStatus;
	order_items: string;
	cancelled_from: OrderStatus | null;
};

function hasDistinctKinds(items: PostedItem[]): boolean {
	const keys = items.map((item) => `${item.product_id}:${item.outcome}:${item.responsible}`);
	return new Set(keys).size === keys.length;
}

function resolveItems(
	items: PostedItem[],
	lines: z.infer<typeof orderItemsSchema>
): NamedItem[] | Refusal {
	const reported = new Map<number, number>();
	const errors: Record<string, string> = {};
	const resolved = items.map((item, index) => {
		const line = lines.find((each) => each.product_id === item.product_id);
		if (undefined === line) {
			errors[`items.${index}.product_id`] = 'Ese producto no está en el pedido';
			return { ...item, name: '' };
		}
		const total = (reported.get(item.product_id) ?? 0) + item.qty;
		reported.set(item.product_id, total);
		if (total > line.qty) {
			errors[`items.${index}.qty`] = `El pedido tiene ${line.qty}: no se pueden reportar más`;
		}
		return { ...item, name: line.name };
	});
	if (0 < Object.keys(errors).length) {
		return fieldsRefusal(errors);
	}
	return hasDistinctKinds(items) ? resolved : refusal('items', ONE_ROW_PER_KIND);
}

async function checkOrder(db: D1Database, save: SaveInput): Promise<NamedItem[] | Refusal> {
	const order = await db
		.prepare(
			`select status, order_items, ${CANCELLED_FROM_SQL} as cancelled_from from orders where id = ?`
		)
		.bind(save.order_id)
		.first<ReportedOrder>();
	if (null === order) {
		return messageRefusal('Ese pedido no existe.');
	}
	const cancellation =
		null === order.cancelled_from ? null : { cancelledFrom: order.cancelled_from };
	const refused = incidentRefusal({ status: order.status, cancellation });
	if (null !== refused) {
		return messageRefusal(refused);
	}
	return resolveItems(save.items, orderItemsSchema.parse(JSON.parse(order.order_items)));
}

type Pairing = {
	paired: { before: IncidentItem; after: NamedItem }[];
	removed: IncidentItem[];
	added: NamedItem[];
};

function isSameRow(before: IncidentItem, after: NamedItem): boolean {
	return (
		before.product_id === after.product_id &&
		before.outcome === after.outcome &&
		before.responsible === after.responsible &&
		before.qty === after.qty
	);
}

const PAIRING_PASSES: ((before: IncidentItem, after: NamedItem) => boolean)[] = [
	isSameRow,
	(before, after) => before.product_id === after.product_id && before.outcome === after.outcome,
	(before, after) => before.product_id === after.product_id
];

type RowMatch = (before: IncidentItem, after: NamedItem) => boolean;

function takePair(
	{ stored, posted }: { stored: IncidentItem[]; posted: NamedItem[] },
	before: IncidentItem,
	matches: RowMatch
): Pairing['paired'] {
	const index = posted.findIndex((after) => matches(before, after));
	if (-1 === index) {
		return [];
	}
	const [after] = posted.splice(index, 1);
	stored.splice(stored.indexOf(before), 1);
	return [{ before, after }];
}

function pairRows(storedRows: IncidentItem[], postedRows: NamedItem[]): Pairing {
	const left = { stored: [...storedRows], posted: [...postedRows] };
	const paired = PAIRING_PASSES.flatMap((matches) =>
		[...left.stored].flatMap((before) => takePair(left, before, matches))
	);
	return { paired, removed: left.stored, added: left.posted };
}

const LOCKED_MESSAGE =
	'Ya tiene responsable: solo el Administrador, el Gerente o un Vendedor pueden cambiarlo o quitarlo.';
const ASSIGN_MESSAGE =
	'Solo el Administrador, el Gerente o un Vendedor pueden asignar el responsable.';

function roleRefusal(pairing: Pairing): Refusal | null {
	const lockedChanged = pairing.paired.some(
		({ before, after }) => isLocked(before) && !isSameRow(before, after)
	);
	if (lockedChanged || pairing.removed.some(isLocked)) {
		return messageRefusal(LOCKED_MESSAGE);
	}
	const assigns = pairing.paired.some(
		({ before, after }) => before.responsible !== after.responsible
	);
	const startsAssigned = pairing.added.some((item) => 'UNDETERMINED' !== item.responsible);
	return assigns || startsAssigned ? messageRefusal(ASSIGN_MESSAGE) : null;
}

function loweredRows(pairing: Pairing): IncidentItem[] {
	const changed = pairing.paired
		.filter(({ before, after }) => before.outcome !== after.outcome || after.qty < before.qty)
		.map(({ before }) => before);
	return [...changed, ...pairing.removed].filter((item) => isSubtracting(item.outcome));
}

async function countBlock(db: D1Database, pairing: Pairing): Promise<Refusal | null> {
	const lowered = loweredRows(pairing);
	const fixed = await hasStockBeenFixedSince(
		db,
		lowered.map((item, index) => ({
			id: index,
			productIds: [item.product_id],
			since: item.reported_at
		}))
	);
	const blocked = lowered.find((_, index) => fixed.has(index));
	if (undefined === blocked) {
		return null;
	}
	return messageRefusal(
		`No se puede cambiar la cantidad perdida o inservible de ${blocked.name}: un conteo aprobado ya la fijó. Puedes cambiar la descripción y lo recuperable.`
	);
}

function storedRows(pairing: Pairing, actor: Actor): IncidentItem[] {
	const now = nowInSeconds();
	const reported = { reported_at: now, reported_by: actor.username };
	const kept = pairing.paired.map(({ before, after }) => {
		const isChanged = before.qty !== after.qty || before.outcome !== after.outcome;
		const kept = { reported_at: before.reported_at, reported_by: before.reported_by };
		return { ...after, ...(isChanged ? reported : kept) };
	});
	const added = pairing.added.map((item) => ({ ...item, ...reported }));
	return [...kept, ...added].map((item) => ({
		product_id: item.product_id,
		name: item.name,
		qty: item.qty,
		outcome: item.outcome,
		responsible: item.responsible,
		reported_at: item.reported_at,
		reported_by: item.reported_by
	}));
}

function orderOf(rows: IncidentItem[], posted: NamedItem[]): IncidentItem[] {
	const position = (item: IncidentItem) =>
		posted.findIndex(
			(each) =>
				each.product_id === item.product_id &&
				each.outcome === item.outcome &&
				each.responsible === item.responsible &&
				each.qty === item.qty
		);
	return [...rows].sort((left, right) => position(left) - position(right));
}

async function findCurrent(db: D1Database, orderId: number): Promise<IncidentRow | null> {
	return db
		.prepare(
			"select * from incidents where order_id = ? and status = 'ACTIVE' order by id desc limit 1"
		)
		.bind(orderId)
		.first<IncidentRow>();
}

async function checkChange(
	db: D1Database,
	{ pairing, actor }: { pairing: Pairing; actor: Actor }
): Promise<Refusal | null> {
	if (!hasAnyRole(actor, POLICIES.incidents)) {
		const refused = roleRefusal(pairing);
		if (null !== refused) {
			return refused;
		}
	}
	return countBlock(db, pairing);
}

type SaveWrite = {
	current: IncidentRow | null;
	rows: IncidentItem[];
	input: SaveInput;
	actor: Actor;
};

function insertStatements(
	db: D1Database,
	{ rows, input, actor }: SaveWrite
): D1PreparedStatement[] {
	const values = {
		order_id: input.order_id,
		incident_items: JSON.stringify(rows),
		incident_description: input.incident_description,
		responsible_party: 'UNDETERMINED',
		status: 'ACTIVE'
	};
	return auditedInsert(db, { table: 'incidents', entityType: 'INCIDENT', actor, values });
}

function updateStatements(
	db: D1Database,
	current: IncidentRow,
	{ rows, input, actor }: SaveWrite
): D1PreparedStatement[] {
	const description =
		'' === input.incident_description ? current.incident_description : input.incident_description;
	return auditedUpdate(db, {
		table: 'incidents',
		entityType: 'INCIDENT',
		actor,
		id: current.id,
		current: {
			incident_items: current.incident_items,
			incident_description: current.incident_description
		},
		changes: { incident_items: JSON.stringify(rows), incident_description: description }
	});
}

function emptySaveRefusal({
	posted,
	current,
	save
}: {
	posted: NamedItem[];
	current: IncidentRow | null;
	save: SaveInput;
}): Refusal | null {
	if (0 < posted.length && '' === save.incident_description) {
		return refusal('incident_description', DESCRIBE);
	}
	return null === current && 0 === posted.length
		? refusal('items', 'Agrega al menos un producto')
		: null;
}

type Checked = { current: IncidentRow | null; posted: NamedItem[]; pairing: Pairing };

async function checkSave(
	db: D1Database,
	{ save, actor }: { save: SaveInput; actor: Actor }
): Promise<Checked | Refusal> {
	const posted = await checkOrder(db, save);
	if ('ok' in posted) {
		return posted;
	}
	const current = await findCurrent(db, save.order_id);
	const empty = emptySaveRefusal({ posted, current, save });
	if (null !== empty) {
		return empty;
	}
	const pairing = pairRows(null === current ? [] : readItems(current), posted);
	return (await checkChange(db, { pairing, actor })) ?? { current, posted, pairing };
}

export async function saveIncident(
	db: D1Database,
	input: unknown,
	actor: Actor | null
): Promise<SaveResult<{ id: number }>> {
	requireRole(actor, POLICIES.anyLogin);
	const parsed = saveSchema.safeParse(input);
	if (!parsed.success) {
		return invalid(parsed.error);
	}
	const save = parsed.data;
	const checked = await checkSave(db, { save, actor });
	if ('ok' in checked) {
		return checked;
	}
	const { current, posted, pairing } = checked;
	const rows = orderOf(storedRows(pairing, actor), posted);
	const write = { current, rows, input: save, actor };
	const before = null === current ? [] : readItems(current);
	const stock = await inventoryStatements(db, actor, stockDifference(before, rows));
	const statements =
		null === current ? insertStatements(db, write) : updateStatements(db, current, write);
	const results = await db.batch([
		...stock,
		...statements,
		hasIncidentStatement(db, save.order_id)
	]);
	const id = null === current ? results[stock.length].meta.last_row_id : current.id;
	return { ok: true, id };
}

export type Reversal = { reason: string; reversedBy: string; reversedAt: number };

export type Incident = {
	id: number;
	items: IncidentItem[];
	description: string;
	status: IncidentStatus;
	reportedAt: number;
	reportedBy: string;
	reversal: Reversal | null;
};

function toIncident(row: IncidentRow): Incident {
	const isReversed = 'REVERSED' === row.status;
	return {
		id: row.id,
		items: readItems(row),
		description: row.incident_description,
		status: row.status,
		reportedAt: row.created_at,
		reportedBy: row.created_by,
		reversal: isReversed
			? {
					reason: row.reversal_reason ?? '',
					reversedBy: row.reversed_by ?? '',
					reversedAt: row.reversed_at ?? 0
				}
			: null
	};
}

export type ActiveIncident = Pick<Incident, 'id' | 'items'>;

export async function listActiveIncidents(
	db: D1Database,
	orderId: number,
	actor: Actor | null
): Promise<ActiveIncident[]> {
	requireRole(actor, POLICIES.anyLogin);
	const { results } = await db
		.prepare("select * from incidents where order_id = ? and status = 'ACTIVE' order by id")
		.bind(orderId)
		.all<IncidentRow>();
	return results.map((row) => ({ id: row.id, items: readItems(row) }));
}

export async function listIncidents(
	db: D1Database,
	orderId: number,
	actor: Actor | null
): Promise<Incident[]> {
	requireRole(actor, POLICIES.anyLogin);
	const { results } = await db
		.prepare('select * from incidents where order_id = ? order by id desc')
		.bind(orderId)
		.all<IncidentRow>();
	return results.map(toIncident);
}
