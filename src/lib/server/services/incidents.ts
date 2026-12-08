import { z } from 'zod';
import { isIncidentReportable } from '$lib/orders';
import { POLICIES } from '$lib/roles';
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

export const INCIDENT_OUTCOMES = ['LOST', 'UNRECOVERABLE', 'RECOVERABLE'] as const;
export const RESPONSIBLE_PARTIES = ['UNDETERMINED', 'CLIENT', 'CARRIER', 'COMPANY'] as const;
export const INCIDENT_STATUSES = ['ACTIVE', 'REVERSED'] as const;

export type IncidentOutcome = (typeof INCIDENT_OUTCOMES)[number];
export type ResponsibleParty = (typeof RESPONSIBLE_PARTIES)[number];
export type IncidentStatus = (typeof INCIDENT_STATUSES)[number];

const SUBTRACTING: readonly IncidentOutcome[] = ['LOST', 'UNRECOVERABLE'];

const idSchema = z.number().int().positive();
const qtySchema = z.number('Escribe la cantidad').int().min(1, 'La cantidad es al menos 1');
const outcomeSchema = z.enum(INCIDENT_OUTCOMES, 'Escoge qué pasó con el producto');

function hasDistinctOutcomes(items: { product_id: number; outcome: IncidentOutcome }[]): boolean {
	const keys = items.map((item) => `${item.product_id}:${item.outcome}`);
	return new Set(keys).size === keys.length;
}

const ONE_ROW_PER_OUTCOME = 'Ese producto ya tiene ese resultado: cambia su cantidad';

export const incidentItemsSchema = z
	.array(
		z.strictObject({
			product_id: idSchema,
			name: z.string().min(1),
			qty: qtySchema,
			outcome: outcomeSchema
		})
	)
	.min(1, 'Agrega al menos un producto')
	.refine(hasDistinctOutcomes, ONE_ROW_PER_OUTCOME);

export type IncidentItem = z.infer<typeof incidentItemsSchema>[number];

const reportSchema = z.object({
	order_id: z.coerce.number().int().positive(),
	incident_description: z.string('Describe qué pasó').trim().min(1, 'Describe qué pasó'),
	items: z
		.array(z.strictObject({ product_id: idSchema, qty: qtySchema, outcome: outcomeSchema }))
		.min(1, 'Agrega al menos un producto')
});

type ReportInput = z.infer<typeof reportSchema>;

function resolveItems(
	items: ReportInput['items'],
	lines: z.infer<typeof orderItemsSchema>
): IncidentItem[] | Refusal {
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
	return 0 < Object.keys(errors).length ? fieldsRefusal(errors) : resolved;
}

function adjustments(items: IncidentItem[], sign: -1 | 1): Map<number, number> {
	const totals = new Map<number, number>();
	for (const item of items.filter((each) => SUBTRACTING.includes(each.outcome))) {
		totals.set(item.product_id, (totals.get(item.product_id) ?? 0) + sign * item.qty);
	}
	return totals;
}

async function inventoryStatements(
	db: D1Database,
	actor: Actor,
	totals: Map<number, number>
): Promise<D1PreparedStatement[]> {
	const { results } = await db
		.prepare('select id, total_quantity from products where id in (select value from json_each(?))')
		.bind(JSON.stringify([...totals.keys()]))
		.all<{ id: number; total_quantity: number }>();
	return results.flatMap(({ id, total_quantity: current }) =>
		auditedUpdate(db, {
			table: 'products',
			entityType: 'PRODUCT',
			action: 'INVENTORY_ADJUSTED',
			actor,
			id,
			current: { total_quantity: current },
			changes: { total_quantity: current + (totals.get(id) ?? 0) }
		})
	);
}

function hasIncidentStatement(db: D1Database, orderId: number): D1PreparedStatement {
	return db
		.prepare(
			"update orders set has_incident = exists (select 1 from incidents where order_id = ? and status = 'ACTIVE') where id = ?"
		)
		.bind(orderId, orderId);
}

type ReportedOrder = {
	status: OrderStatus;
	order_items: string;
	cancelled_from: OrderStatus | null;
};

async function checkReport(db: D1Database, report: ReportInput): Promise<IncidentItem[] | Refusal> {
	const order = await db
		.prepare(
			`select status, order_items, ${CANCELLED_FROM_SQL} as cancelled_from from orders where id = ?`
		)
		.bind(report.order_id)
		.first<ReportedOrder>();
	if (null === order) {
		return messageRefusal('Ese pedido no existe.');
	}
	const cancellation =
		null === order.cancelled_from ? null : { cancelledFrom: order.cancelled_from };
	if (!isIncidentReportable({ status: order.status, cancellation })) {
		return messageRefusal('Una novedad se reporta cuando el pedido ya se entregó.');
	}
	const lines = orderItemsSchema.parse(JSON.parse(order.order_items));
	const resolved = resolveItems(report.items, lines);
	if ('ok' in resolved) {
		return resolved;
	}
	const items = incidentItemsSchema.safeParse(resolved);
	return items.success ? items.data : refusal('items', items.error.issues[0].message);
}

export async function reportIncident(
	db: D1Database,
	input: unknown,
	actor: Actor | null
): Promise<SaveResult<{ id: number }>> {
	requireRole(actor, POLICIES.anyLogin);
	const parsed = reportSchema.safeParse(input);
	if (!parsed.success) {
		return invalid(parsed.error);
	}
	const report = parsed.data;
	const items = await checkReport(db, report);
	if ('ok' in items) {
		return items;
	}
	const values = {
		order_id: report.order_id,
		incident_items: JSON.stringify(items),
		incident_description: report.incident_description,
		responsible_party: 'UNDETERMINED',
		status: 'ACTIVE'
	};
	const results = await db.batch([
		...auditedInsert(db, { table: 'incidents', entityType: 'INCIDENT', actor, values }),
		...(await inventoryStatements(db, actor, adjustments(items, -1))),
		hasIncidentStatement(db, report.order_id)
	]);
	return { ok: true, id: results[0].meta.last_row_id };
}

export type Reversal = { reason: string; reversedBy: string; reversedAt: number };

export type Incident = {
	id: number;
	items: IncidentItem[];
	description: string;
	responsibleParty: ResponsibleParty;
	status: IncidentStatus;
	reportedAt: number;
	reportedBy: string;
	reversal: Reversal | null;
	reversalBlock: string | null;
	isFrozen: boolean;
	isReportedByActor: boolean;
} & IncidentRights;

export type IncidentRights = {
	canCorrect: boolean;
	canReverse: boolean;
	canSetResponsibleParty: boolean;
};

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

function isFrozen(row: IncidentRow): boolean {
	return 'UNDETERMINED' !== row.responsible_party;
}

function isReporter(row: IncidentRow, actor: Actor): boolean {
	return row.created_by === actor.username;
}

function mayCorrect(row: IncidentRow, actor: Actor): boolean {
	const mayTouch = hasAnyRole(actor, POLICIES.incidents) || isReporter(row, actor);
	return 'ACTIVE' === row.status && !isFrozen(row) && mayTouch;
}

function mayReverse(row: IncidentRow, actor: Actor): boolean {
	const isOwnUnfrozen = isReporter(row, actor) && !isFrozen(row);
	return 'ACTIVE' === row.status && (hasAnyRole(actor, POLICIES.incidents) || isOwnUnfrozen);
}

function rightsOf(row: IncidentRow, actor: Actor): IncidentRights {
	return {
		canCorrect: mayCorrect(row, actor),
		canReverse: mayReverse(row, actor),
		canSetResponsibleParty: 'ACTIVE' === row.status && hasAnyRole(actor, POLICIES.incidents)
	};
}

type IncidentFacts = Omit<
	Incident,
	'reversalBlock' | 'isFrozen' | 'isReportedByActor' | keyof IncidentRights
>;

function toIncident(row: IncidentRow): IncidentFacts {
	const isReversed = 'REVERSED' === row.status;
	return {
		id: row.id,
		items: incidentItemsSchema.parse(JSON.parse(row.incident_items)),
		description: row.incident_description,
		responsibleParty: row.responsible_party,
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

export type ActiveIncident = Pick<Incident, 'id' | 'items' | 'responsibleParty'>;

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
	return results.map((row) => {
		const { id, items, responsibleParty } = toIncident(row);
		return { id, items, responsibleParty };
	});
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
	const blocks = await reversalBlocks(db, results.filter(isActive));
	return results.map((row) => ({
		...toIncident(row),
		reversalBlock: blocks.get(row.id) ?? null,
		isFrozen: isFrozen(row),
		isReportedByActor: isReporter(row, actor),
		...rightsOf(row, actor)
	}));
}

function isActive(row: IncidentRow): boolean {
	return 'ACTIVE' === row.status;
}

function subtractedItems(row: IncidentRow): IncidentItem[] {
	return toIncident(row).items.filter((item) => SUBTRACTING.includes(item.outcome));
}

function blockMessage(items: IncidentItem[], fixed: number | undefined): string | null {
	const name = items.find((item) => item.product_id === fixed)?.name;
	return undefined === name ? null : `Un conteo aprobado después ya fijó ${name}`;
}

async function reversalBlocks(
	db: D1Database,
	rows: IncidentRow[]
): Promise<Map<number, string | null>> {
	const subtracted = rows.map((row) => ({ incidentId: row.id, items: subtractedItems(row) }));
	const fixed = await firstFixedProducts(
		db,
		subtracted.map(({ incidentId, items }) => ({
			incidentId,
			productIds: items.map((item) => item.product_id)
		}))
	);
	return new Map(
		subtracted.map(({ incidentId, items }) => [
			incidentId,
			blockMessage(items, fixed.get(incidentId))
		])
	);
}

async function reversalBlock(db: D1Database, row: IncidentRow): Promise<string | null> {
	return (await reversalBlocks(db, [row])).get(row.id) ?? null;
}

type FixedProductQuestion = { incidentId: number; productIds: number[] };

async function firstFixedProducts(
	db: D1Database,
	questions: FixedProductQuestion[]
): Promise<Map<number, number>> {
	const asked = questions.filter((question) => 0 < question.productIds.length);
	if (0 === asked.length) {
		return new Map();
	}
	const { results } = await db
		.prepare(
			`select question.incident_id, (select json_extract(item.value, '$.product_id')
				from inventory_counts join events on events.entity_type = 'INVENTORY_COUNT' and events.entity_id = inventory_counts.id and events.action = 'APPROVED', json_each(inventory_counts.inventory_items) as item
				where inventory_counts.status = 'APPROVED' and json_extract(item.value, '$.applied') = 1
				and json_extract(item.value, '$.product_id') in (select value from json_each(question.product_ids))
				and events.id > (select id from events where entity_type = 'INCIDENT' and entity_id = question.incident_id and action = 'CREATED')
				limit 1) as product_id
			from (select json_extract(value, '$.incidentId') as incident_id,
				json_extract(value, '$.productIds') as product_ids from json_each(?1)) as question`
		)
		.bind(JSON.stringify(asked))
		.all<{ incident_id: number; product_id: number | null }>();
	return new Map(
		results.flatMap((row) => (null === row.product_id ? [] : [[row.incident_id, row.product_id]]))
	);
}

async function firstFixedProduct(
	db: D1Database,
	incidentId: number,
	productIds: number[]
): Promise<number | null> {
	return (await firstFixedProducts(db, [{ incidentId, productIds }])).get(incidentId) ?? null;
}

const incidentIdSchema = z.coerce.number().int().positive();

const reversalSchema = z.object({
	id: incidentIdSchema,
	reason: z.string('Escribe el motivo').trim().min(1, 'Escribe el motivo')
});

const responsibleSchema = z.object({
	id: incidentIdSchema,
	responsible_party: z.enum(RESPONSIBLE_PARTIES, 'Escoge el responsable')
});

async function findActive(db: D1Database, id: number): Promise<IncidentRow | Refusal> {
	const row = await db
		.prepare('select * from incidents where id = ?')
		.bind(id)
		.first<IncidentRow>();
	if (null === row) {
		return messageRefusal('Esa novedad no existe.');
	}
	return 'ACTIVE' === row.status ? row : messageRefusal('Esa novedad ya fue revertida.');
}

function reversalStatements(
	db: D1Database,
	actor: Actor,
	{ id, reason }: z.infer<typeof reversalSchema>
): D1PreparedStatement[] {
	const reversal = {
		status: 'REVERSED',
		reversal_reason: reason,
		reversed_by: actor.username,
		reversed_at: nowInSeconds()
	};
	const current = {
		status: 'ACTIVE',
		reversal_reason: null,
		reversed_by: null,
		reversed_at: null
	};
	return auditedUpdate(db, {
		table: 'incidents',
		entityType: 'INCIDENT',
		action: 'REVERSED',
		actor,
		id,
		current,
		changes: reversal,
		reason
	});
}

function reversalRefusal(row: IncidentRow, actor: Actor): Refusal | null {
	if (mayReverse(row, actor)) {
		return null;
	}
	return isReporter(row, actor)
		? messageRefusal('El Gerente ya le puso responsable: no se puede revertir.')
		: messageRefusal('Solo quien la reportó o el Gerente puede revertirla.');
}

export async function reverseIncident(
	db: D1Database,
	input: unknown,
	actor: Actor | null
): Promise<SaveResult<{ id: number }>> {
	requireRole(actor, POLICIES.anyLogin);
	const parsed = reversalSchema.safeParse(input);
	if (!parsed.success) {
		return invalid(parsed.error);
	}
	const { id } = parsed.data;
	const row = await findActive(db, id);
	if ('ok' in row) {
		return row;
	}
	const notAllowed = reversalRefusal(row, actor);
	if (null !== notAllowed) {
		return notAllowed;
	}
	const block = await reversalBlock(db, row);
	if (null !== block) {
		return messageRefusal(block);
	}
	await db.batch([
		...reversalStatements(db, actor, parsed.data),
		...(await inventoryStatements(db, actor, adjustments(toIncident(row).items, 1))),
		hasIncidentStatement(db, row.order_id)
	]);
	return { ok: true, id };
}

export async function setResponsibleParty(
	db: D1Database,
	input: unknown,
	actor: Actor | null
): Promise<SaveResult<{ id: number }>> {
	requireRole(actor, POLICIES.incidents);
	const parsed = responsibleSchema.safeParse(input);
	if (!parsed.success) {
		return invalid(parsed.error);
	}
	const { id, responsible_party: party } = parsed.data;
	const row = await findActive(db, id);
	if ('ok' in row) {
		return row;
	}
	const current = { responsible_party: row.responsible_party };
	const changes = { responsible_party: party };
	const write = { table: 'incidents', entityType: 'INCIDENT', actor, id, current, changes };
	const statements = auditedUpdate(db, write);
	if (0 < statements.length) {
		await db.batch(statements);
	}
	return { ok: true, id };
}

const correctionSchema = reportSchema.omit({ order_id: true }).extend({ id: incidentIdSchema });

function stockDifference(before: IncidentItem[], after: IncidentItem[]): Map<number, number> {
	const totals = adjustments(before, 1);
	for (const [productId, qty] of adjustments(after, -1)) {
		totals.set(productId, (totals.get(productId) ?? 0) + qty);
	}
	return new Map([...totals].filter(([, qty]) => 0 !== qty));
}

function correctionRefusal(row: IncidentRow, actor: Actor): Refusal | null {
	if (mayCorrect(row, actor)) {
		return null;
	}
	return isFrozen(row)
		? messageRefusal('El Gerente ya le puso responsable: no se puede corregir.')
		: messageRefusal('Solo quien la reportó o el Gerente puede corregirla.');
}

async function countBlock(
	db: D1Database,
	row: IncidentRow,
	items: IncidentItem[]
): Promise<Refusal | null> {
	const before = toIncident(row).items;
	const moved = stockDifference(before, items);
	const fixed = await firstFixedProduct(db, row.id, [...moved.keys()]);
	const name = [...before, ...items].find((item) => item.product_id === fixed)?.name;
	if (undefined === name) {
		return null;
	}
	return messageRefusal(
		`No se puede cambiar la cantidad perdida o inservible de ${name}: un conteo aprobado ya la fijó. Puedes cambiar la descripción y lo recuperable.`
	);
}

async function checkCorrection(
	db: D1Database,
	row: IncidentRow,
	{ correction, actor }: { correction: z.infer<typeof correctionSchema>; actor: Actor }
): Promise<IncidentItem[] | Refusal> {
	const notAllowed = correctionRefusal(row, actor);
	if (null !== notAllowed) {
		return notAllowed;
	}
	const items = await checkReport(db, { ...correction, order_id: row.order_id });
	if ('ok' in items) {
		return items;
	}
	return (await countBlock(db, row, items)) ?? items;
}

async function correctionStatements(
	db: D1Database,
	row: IncidentRow,
	{ items, description, actor }: { items: IncidentItem[]; description: string; actor: Actor }
): Promise<D1PreparedStatement[]> {
	const current = {
		incident_items: row.incident_items,
		incident_description: row.incident_description
	};
	const changes = { incident_items: JSON.stringify(items), incident_description: description };
	const write = { table: 'incidents', entityType: 'INCIDENT', actor, id: row.id, current, changes };
	return [
		...auditedUpdate(db, write),
		...(await inventoryStatements(db, actor, stockDifference(toIncident(row).items, items))),
		hasIncidentStatement(db, row.order_id)
	];
}

export async function correctIncident(
	db: D1Database,
	input: unknown,
	actor: Actor | null
): Promise<SaveResult<{ id: number }>> {
	requireRole(actor, POLICIES.anyLogin);
	const parsed = correctionSchema.safeParse(input);
	if (!parsed.success) {
		return invalid(parsed.error);
	}
	const { id } = parsed.data;
	const row = await findActive(db, id);
	if ('ok' in row) {
		return row;
	}
	const items = await checkCorrection(db, row, { correction: parsed.data, actor });
	if ('ok' in items) {
		return items;
	}
	const correction = { items, description: parsed.data.incident_description, actor };
	await db.batch(await correctionStatements(db, row, correction));
	return { ok: true, id };
}
