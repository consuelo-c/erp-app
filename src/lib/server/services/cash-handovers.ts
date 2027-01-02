import { z } from 'zod';
import { addDays, getTodaysDate, getWeekStart } from '#lib/datetime.ts';
import { CASH_CONCEPT_LABELS } from '#lib/labels.ts';
import type { LatestCuadre } from '#lib/latest-cuadre.ts';
import type { SortDirection } from '#lib/list-sort.ts';
import { parsePesos } from '#lib/payroll.ts';
import { holdsAnyRole, POLICIES, type Role } from '#lib/roles.ts';
import { hasAnyRole, refusedFor, requireRole, type Actor } from '../actor';
import { auditedInsert, type Row } from '../audit';
import { invalid, messageRefusal, refusal, type Refusal, type SaveResult } from '../result';
import { optional, orderBySql, PAGE_SIZE, paginate, sortFields } from '../query';
import {
	employeeHasTab,
	hasActiveCashEnvelope,
	hasCashEnvelope,
	movementStatements,
	parseRoles,
	readMovementAttributes,
	type CashConcept
} from './cash';

const HOLDER_SQL = `json_extract(cash_movements.attributes, '$.holder_employee_id')`;

const RECEIVER_SQL = `json_extract(cash_handovers.attributes, '$.receiver_employee_id')`;

const IS_COUNT_SQL = `'COUNT' is json_extract(cash_handovers.attributes, '$.kind')`;

const DEPOSITS_AMOUNT_SQL = `(select coalesce(sum(json_extract(deposit.value, '$.amount')), 0)
	from json_each(cash_handovers.attributes, '$.deposits') as deposit)`;

const HANDOVER_VALUE_SQL = `(cash_handovers.amount + ${DEPOSITS_AMOUNT_SQL})`;

function sequenceSql(entityType: string, idSql: string): string {
	return `coalesce((select events.id from events where events.entity_type = '${entityType}'
		and events.entity_id = ${idSql} and events.action = 'CREATED'), 0)`;
}

function employeeNameSql(employeeIdSql: string): string {
	return `(select contacts.full_name from employees join contacts on contacts.id = employees.contact_id
		where employees.id = ${employeeIdSql})`;
}

const handoverAttributesSchema = z.object({
	receiver_employee_id: z.number().int().positive().optional(),
	deposits: z
		.array(z.object({ order_id: z.number().int().positive(), amount: z.number().int() }))
		.default([]),
	kind: z.literal('COUNT').optional(),
	counted: z.number().int().optional(),
	difference: z.number().int().optional()
});

const newHandoverAttributesSchema = handoverAttributesSchema.omit({ deposits: true }).strict();

function latestCountSql(employeeIdSql: string, column: string): string {
	return `(select ${column} from cash_handovers as line where line.employee_id = ${employeeIdSql}
		and 'COUNT' is json_extract(line.attributes, '$.kind')
		order by line.handover_date desc, ${sequenceSql('CASH_HANDOVER', 'line.id')} desc limit 1)`;
}

function pastCountSql(employeeIdSql: string, dateSql: string, rowSequenceSql: string): string {
	const countDate = latestCountSql(employeeIdSql, 'line.handover_date');
	const countSequence = latestCountSql(employeeIdSql, sequenceSql('CASH_HANDOVER', 'line.id'));
	return `(${countDate} is null or ${dateSql} > ${countDate}
		or (${dateSql} = ${countDate} and ${rowSequenceSql} > ${countSequence}))`;
}

export async function getLatestCuadre(
	db: D1Database,
	employeeId: number
): Promise<LatestCuadre | null> {
	return db
		.prepare(
			`select ${employeeNameSql('line.employee_id')} as name, line.handover_date as date,
				${sequenceSql('CASH_HANDOVER', 'line.id')} as sequence
			from cash_handovers as line
			where line.employee_id = ?1 and 'COUNT' is json_extract(line.attributes, '$.kind')
			order by line.handover_date desc, sequence desc limit 1`
		)
		.bind(employeeId)
		.first<LatestCuadre>();
}

export async function getMovementCuadreCheck(
	db: D1Database,
	movement: { id: number; holderEmployeeId: number | null }
): Promise<{ latestCuadre: LatestCuadre | null; recordedSequence: number }> {
	const recorded = await db
		.prepare(`select ${sequenceSql('CASH_MOVEMENT', '?1')} as sequence`)
		.bind(movement.id)
		.first<{ sequence: number }>();
	return {
		latestCuadre:
			null === movement.holderEmployeeId
				? null
				: await getLatestCuadre(db, movement.holderEmployeeId),
		recordedSequence: recorded!.sequence
	};
}

const MOVEMENT_SEQUENCE_SQL = sequenceSql('CASH_MOVEMENT', 'cash_movements.id');
const HANDOVER_SEQUENCE_SQL = sequenceSql('CASH_HANDOVER', 'cash_handovers.id');

function balanceSql(employeeIdSql: string): string {
	const past = pastCountSql(employeeIdSql, 'cash_movements.movement_date', MOVEMENT_SEQUENCE_SQL);
	const pastHandover = pastCountSql(
		employeeIdSql,
		'cash_handovers.handover_date',
		HANDOVER_SEQUENCE_SQL
	);
	return `(coalesce(${latestCountSql(employeeIdSql, "json_extract(line.attributes, '$.counted')")}, 0)
		+ (select coalesce(sum(amount), 0) from cash_movements
			where ${HOLDER_SQL} = ${employeeIdSql} and payment_method = 'CASH' and ${past})
		+ (select coalesce(sum(${HANDOVER_VALUE_SQL}), 0) from cash_handovers
			where ${RECEIVER_SQL} = ${employeeIdSql} and ${pastHandover})
		- (select coalesce(sum(${HANDOVER_VALUE_SQL}), 0) from cash_handovers
			where cash_handovers.employee_id = ${employeeIdSql} and not ${IS_COUNT_SQL}
			and ${pastHandover}))`;
}

async function sumBalance(db: D1Database, employeeId: number): Promise<number> {
	const row = await db
		.prepare(`select ${balanceSql('?1')} as balance`)
		.bind(employeeId)
		.first<{ balance: number }>();
	return row!.balance;
}

async function sumDepositsToReturn(db: D1Database): Promise<number> {
	const row = await db
		.prepare(
			`select coalesce(sum(held), 0) as total from (
				select sum(case when 'DEPOSIT_REFUND' = concept or 'CASH' = payment_method
					then amount else 0 end) as held
				from cash_movements
				where entity_type = 'ORDER' and concept in ('SECURITY_DEPOSIT', 'DEPOSIT_REFUND')
				group by entity_id
				having max('SECURITY_DEPOSIT' = concept and 'CASH' = payment_method and 0 < amount)
			) where 0 < held`
		)
		.first<{ total: number }>();
	return row!.total;
}

export type StatementAnchor =
	{ kind: 'HANDOVER'; date: string; counterpart: string | null } | { kind: 'COUNT'; date: string };

type AnchorRow = {
	handover_date: string;
	sequence: number;
	attributes: string;
	receiver: string | null;
};

async function findAnchor(
	db: D1Database,
	employeeId: number
): Promise<{ anchor: StatementAnchor; sequence: number; counted: number | undefined } | null> {
	const row = await db
		.prepare(
			`select handover_date, attributes, ${employeeNameSql(RECEIVER_SQL)} as receiver,
				${sequenceSql('CASH_HANDOVER', 'cash_handovers.id')} as sequence
			from cash_handovers where employee_id = ?
			order by handover_date desc, sequence desc limit 1`
		)
		.bind(employeeId)
		.first<AnchorRow>();
	if (null === row) {
		return null;
	}
	const { kind, counted } = handoverAttributesSchema.parse(JSON.parse(row.attributes));
	const date = row.handover_date;
	const anchor: StatementAnchor =
		'COUNT' === kind
			? { kind: 'COUNT', date }
			: { kind: 'HANDOVER', date, counterpart: row.receiver };
	return { anchor, sequence: row.sequence, counted };
}

export async function findAnchorDate(db: D1Database, employeeId: number): Promise<string | null> {
	return (await findAnchor(db, employeeId))?.anchor.date ?? null;
}

export const STATEMENT_LINES = [
	'ORDER_PAYMENTS',
	'DEPOSITS_RECEIVED',
	'HANDOVERS_RECEIVED',
	'OTHER_INCOME',
	'DEPOSITS_RETURNED',
	'EXPENSES'
] as const;

export type StatementLineKind = (typeof STATEMENT_LINES)[number];

export type StatementRow = {
	key: string;
	date: string;
	text: string;
	amount: number;
	isCorrection: boolean;
};

export type StatementLine = {
	kind: StatementLineKind;
	total: number;
	isOutgoing: boolean;
	rows: StatementRow[];
};

const OUTGOING_LINES: readonly StatementLineKind[] = ['DEPOSITS_RETURNED', 'EXPENSES'];

const LINE_OF_CONCEPT: Partial<Record<CashConcept, StatementLineKind>> = {
	INSTALLMENT: 'ORDER_PAYMENTS',
	CANCELLATION_FEE: 'ORDER_PAYMENTS',
	DAMAGE_CHARGE: 'ORDER_PAYMENTS',
	SECURITY_DEPOSIT: 'DEPOSITS_RECEIVED',
	OTHER_INCOME: 'OTHER_INCOME',
	DEPOSIT_REFUND: 'DEPOSITS_RETURNED'
};

const ORDER_ROW_NAMES: Partial<Record<CashConcept, string>> = {
	INSTALLMENT: 'Pago del pedido',
	SECURITY_DEPOSIT: 'Depósito del pedido',
	DEPOSIT_REFUND: 'Devolución del depósito'
};

type SourceRow = {
	source: 'MOVEMENT' | 'HANDOVER';
	id: number;
	concept: CashConcept | null;
	amount: number;
	row_date: string;
	entity_type: string | null;
	entity_id: number | null;
	reverses_id: number | null;
	attributes: string;
	client_name: string | null;
	counterpart: string | null;
};

function lineOf(row: SourceRow): StatementLineKind {
	if (null === row.concept) {
		return 'HANDOVERS_RECEIVED';
	}
	return LINE_OF_CONCEPT[row.concept] ?? 'EXPENSES';
}

function movementText(row: SourceRow, concept: CashConcept): string {
	if ('ORDER' === row.entity_type) {
		const name = ORDER_ROW_NAMES[concept] ?? `${CASH_CONCEPT_LABELS[concept]} del pedido`;
		const client = null === row.client_name ? '' : ` – ${row.client_name}`;
		return `${name} #${row.entity_id}${client}`;
	}
	const { description } = readMovementAttributes(row.attributes);
	const label = CASH_CONCEPT_LABELS[concept];
	return undefined === description ? label : `${label}: ${description}`;
}

function rowText(row: SourceRow): string {
	return null === row.concept
		? `Entrega de ${row.counterpart ?? 'la caja'}`
		: movementText(row, row.concept);
}

function toStatementRow(row: SourceRow): StatementRow {
	return {
		key: `${row.source}:${row.id}`,
		date: row.row_date,
		text: rowText(row),
		amount: row.amount,
		isCorrection: null !== row.reverses_id
	};
}

type Since = { date: string | null; sequence: number };

async function listRowsSince(
	db: D1Database,
	employeeId: number,
	since: Since | null
): Promise<SourceRow[]> {
	const { results } = await db
		.prepare(
			`select * from (
				select 'MOVEMENT' as source, id, concept, amount, movement_date as row_date, entity_type,
					entity_id, reverses_id, attributes,
					(select json_extract(orders.client_attributes, '$.name') from orders
						where 'ORDER' = cash_movements.entity_type and orders.id = cash_movements.entity_id)
						as client_name,
					null as counterpart, ${sequenceSql('CASH_MOVEMENT', 'cash_movements.id')} as sequence
				from cash_movements where ${HOLDER_SQL} = ?1 and payment_method = 'CASH'
				union all
				select 'HANDOVER', id, null, ${HANDOVER_VALUE_SQL}, handover_date, null, null, null,
					attributes, null, ${employeeNameSql('cash_handovers.employee_id')},
					${sequenceSql('CASH_HANDOVER', 'cash_handovers.id')}
				from cash_handovers where ${RECEIVER_SQL} = ?1
			)
			where ${pastCountSql('?1', 'row_date', 'sequence')}
				and (?2 is null or row_date > ?2 or sequence > ?3)
			order by row_date, sequence`
		)
		.bind(employeeId, since?.date ?? null, since?.sequence ?? 0)
		.all<SourceRow>();
	return results;
}

function sumAmounts(rows: { amount: number }[]): number {
	return rows.reduce((total, row) => total + row.amount, 0);
}

function isShownLine({ kind, rows }: StatementLine): boolean {
	return 'OTHER_INCOME' !== kind || 0 < rows.length;
}

function buildLines(rows: SourceRow[]): StatementLine[] {
	return STATEMENT_LINES.map((kind) => {
		const own = rows.filter((row) => lineOf(row) === kind).map(toStatementRow);
		return { kind, total: sumAmounts(own), isOutgoing: OUTGOING_LINES.includes(kind), rows: own };
	}).filter(isShownLine);
}

export type CashStatement = {
	employeeId: number;
	anchor: StatementAnchor | null;
	opening: number;
	lines: StatementLine[];
	closing: number;
	allows: { record: string | null; count: string | null; history: string | null };
	isOwn: boolean;
};

function sinceAnchor(anchor: StatementAnchor, sequence: number): Since {
	return 'COUNT' === anchor.kind ? { date: null, sequence } : { date: anchor.date, sequence };
}

async function readStatement(
	db: D1Database,
	employeeId: number
): Promise<Omit<CashStatement, 'allows' | 'isOwn'>> {
	const found = await findAnchor(db, employeeId);
	const since = null === found ? null : sinceAnchor(found.anchor, found.sequence);
	const [rows, closing] = await Promise.all([
		listRowsSince(db, employeeId, since),
		sumBalance(db, employeeId)
	]);
	return {
		employeeId,
		anchor: found?.anchor ?? null,
		opening: found?.counted ?? closing - sumAmounts(rows),
		lines: buildLines(rows),
		closing
	};
}

const employeeIdInputSchema = z.object({ employee_id: z.coerce.number().int().positive() });

function canReadTab(actor: Actor, employeeId: number): boolean {
	return hasAnyRole(actor, POLICIES.managesCash) || actor.employeeId === employeeId;
}

export async function getCashStatement(
	db: D1Database,
	input: unknown,
	actor: Actor | null
): Promise<CashStatement | null> {
	requireRole(actor, POLICIES.readsCashTab);
	const typed = employeeIdInputSchema.safeParse(input);
	if (!typed.success) {
		return null;
	}
	const { employee_id: employeeId } = typed.data;
	if (!canReadTab(actor, employeeId) || !(await employeeHasTab(db, employeeId))) {
		return null;
	}
	return buildStatement(db, employeeId, actor);
}

async function buildStatement(
	db: D1Database,
	employeeId: number,
	actor: Actor
): Promise<CashStatement> {
	return {
		...(await readStatement(db, employeeId)),
		allows: {
			record: refusedFor(actor, POLICIES.receivesHandovers, null),
			count: refusedFor(actor, POLICIES.countsCash, null),
			history: refusedFor(actor, POLICIES.managesCash, null)
		},
		isOwn: actor.employeeId === employeeId
	};
}

const HANDOVER_SORTS = ['date', 'from', 'to', 'amount', 'deposits', 'total'] as const;

const handoverListSchema = z.object({
	from: optional(z.iso.date()),
	to: optional(z.iso.date()),
	person: optional(z.coerce.number().int().positive()),
	...sortFields(HANDOVER_SORTS),
	page: z.coerce.number().int().min(1).catch(1)
});

export type DateRange = { from: string; to: string };

export type HandoverSort = (typeof HANDOVER_SORTS)[number];

export type HandoverListFilters = {
	from: string;
	to: string;
	person: number | undefined;
	sort: HandoverSort | undefined;
	direction: SortDirection | undefined;
	page: number;
};

export type HandoverListRow = {
	id: number;
	handoverDate: string;
	giver: string;
	giverId: number;
	receiver: string | null;
	receiverId: number | null;
	isCount: boolean;
	amount: number;
	depositsAmount: number;
	orderIds: number[];
	note: string | null;
	difference: number | null;
	recordedBy: string;
	recordedAt: number | null;
};

export type HandoverTotals = { amount: number; depositsAmount: number; total: number };

export type HandoverList = {
	handovers: HandoverListRow[];
	hasRecords: boolean;
	count: number;
	pageCount: number;
	totals: HandoverTotals;
	depositsToReturn: number;
	allows: { mine: string | null; receive: string | null; count: string | null };
	filters: HandoverListFilters;
};

function handoverListWeek(date: string): DateRange {
	const weekStart = getWeekStart(date);
	return { from: weekStart, to: addDays(weekStart, 6) };
}

function handoverListFilters(input: unknown, canFilterPerson: boolean): HandoverListFilters {
	const parsed = handoverListSchema.parse(input ?? {});
	const week = handoverListWeek(getTodaysDate());
	return {
		from: parsed.from ?? week.from,
		to: parsed.to ?? week.to,
		person: canFilterPerson ? parsed.person : undefined,
		sort: parsed.sort,
		direction: parsed.direction,
		page: parsed.page
	};
}

function personScope(actor: Actor, person: number | undefined) {
	if (hasAnyRole(actor, POLICIES.managesCash)) {
		return undefined === person
			? null
			: { sql: `(employee_id = ? or ${RECEIVER_SQL} = ?)`, params: [person, person] };
	}
	const own = actor.employeeId ?? 0;
	return { sql: `(employee_id = ? or ${RECEIVER_SQL} = ?)`, params: [own, own] };
}

function handoverListWhere({ from, to, person }: HandoverListFilters, actor: Actor) {
	const scope = personScope(actor, person);
	return {
		sql: `handover_date between ? and ?${null === scope ? '' : ` and ${scope.sql}`}`,
		params: [from, to, ...(scope?.params ?? [])] as unknown[]
	};
}

type HandoverQueryRow = {
	id: number;
	handover_date: string;
	employee_id: number;
	receiver_id: number | null;
	giver: string;
	receiver: string | null;
	amount: number;
	attributes: string;
	note: string | null;
	created_by: string;
	created_at: number;
	recorder_name: string | null;
};

function readHandoverAttributes(attributes: string): Pick<
	HandoverListRow,
	'depositsAmount' | 'orderIds' | 'isCount' | 'difference'
> & {
	counted: number;
} {
	const { deposits, kind, counted, difference } = handoverAttributesSchema.parse(
		JSON.parse(attributes)
	);
	return {
		depositsAmount: sumAmounts(deposits),
		orderIds: deposits.map((deposit) => deposit.order_id),
		isCount: 'COUNT' === kind,
		difference: difference ?? null,
		counted: counted ?? 0
	};
}

function toHandoverListRow(row: HandoverQueryRow): HandoverListRow {
	const { counted, ...attributes } = readHandoverAttributes(row.attributes);
	return {
		id: row.id,
		handoverDate: row.handover_date,
		giver: row.giver,
		giverId: row.employee_id,
		receiver: row.receiver,
		receiverId: row.receiver_id,
		...attributes,
		amount: attributes.isCount ? counted : row.amount,
		note: row.note,
		recordedBy: 'system' === row.created_by ? 'Sistema' : (row.recorder_name ?? row.created_by),
		recordedAt: row.created_at
	};
}

const COUNTED_SQL = `coalesce(json_extract(cash_handovers.attributes, '$.counted'), 0)`;
const SHOWN_AMOUNT_SQL = `(case when ${IS_COUNT_SQL} then ${COUNTED_SQL} else cash_handovers.amount end)`;

const HANDOVER_SORT_SQL = {
	columns: {
		date: 'cash_handovers.handover_date',
		from: employeeNameSql('cash_handovers.employee_id'),
		to: `(case when ${IS_COUNT_SQL} then 'Cuadre' else coalesce(${employeeNameSql(RECEIVER_SQL)}, 'Caja') end)`,
		amount: SHOWN_AMOUNT_SQL,
		deposits: DEPOSITS_AMOUNT_SQL,
		total: `(${SHOWN_AMOUNT_SQL} + ${DEPOSITS_AMOUNT_SQL})`
	},
	latestFirst: 'date',
	idSql: 'cash_handovers.id'
} as const;

function handoverOrderSql(filters: HandoverListFilters): string {
	const leavesCountsLast = 'deposits' === filters.sort || 'total' === filters.sort;
	const order = orderBySql(filters, HANDOVER_SORT_SQL);
	return leavesCountsLast ? `${IS_COUNT_SQL} asc, ${order}` : order;
}

function handoverAllows(actor: Actor): HandoverList['allows'] {
	return {
		mine: hasAnyRole(actor, POLICIES.managesCash)
			? 'Usted es la caja: no tiene efectivo por entregar'
			: null,
		receive: hasAnyRole(actor, POLICIES.receivesHandovers)
			? null
			: 'Un conductor no recibe entregas',
		count: refusedFor(actor, POLICIES.countsCash, null)
	};
}

async function readHandoverPage(
	db: D1Database,
	query: { filters: HandoverListFilters; where: { sql: string; params: unknown[] }; offset: number }
): Promise<HandoverListRow[]> {
	const { filters, where, offset } = query;
	const { results } = await db
		.prepare(
			`select id, handover_date, amount, attributes, note, employee_id, created_by, created_at,
				${RECEIVER_SQL} as receiver_id,
				${employeeNameSql('cash_handovers.employee_id')} as giver,
				${employeeNameSql(RECEIVER_SQL)} as receiver,
				(select contacts.full_name from users
					join employees on employees.id = users.employee_id
					join contacts on contacts.id = employees.contact_id
					where users.username = cash_handovers.created_by) as recorder_name
			from cash_handovers where ${where.sql}
			order by ${handoverOrderSql(filters)} limit ? offset ?`
		)
		.bind(...where.params, PAGE_SIZE, offset)
		.all<HandoverQueryRow>();
	return results.map(toHandoverListRow);
}

async function hasHandovers(db: D1Database, actor: Actor): Promise<boolean> {
	const scope = personScope(actor, undefined);
	const found = await db
		.prepare(`select exists (select 1 from cash_handovers where ${scope?.sql ?? '1'}) as found`)
		.bind(...(scope?.params ?? []))
		.first<{ found: number }>();
	return 1 === found?.found;
}

export async function listHandovers(
	db: D1Database,
	input: unknown,
	actor: Actor | null
): Promise<HandoverList> {
	requireRole(actor, POLICIES.readsCashTab);
	const applied = handoverListFilters(input, hasAnyRole(actor, POLICIES.managesCash));
	const where = handoverListWhere(applied, actor);
	const [{ count, totals }, depositsToReturn, hasRecords] = await Promise.all([
		sumHandoverList(db, where),
		sumDepositsToReturn(db),
		hasHandovers(db, actor)
	]);
	const { page, pageCount, offset } = paginate(count, applied.page, PAGE_SIZE);
	return {
		handovers: await readHandoverPage(db, { filters: applied, where, offset }),
		hasRecords,
		count,
		pageCount,
		totals,
		depositsToReturn,
		allows: handoverAllows(actor),
		filters: { ...applied, page }
	};
}

async function sumHandoverList(
	db: D1Database,
	where: { sql: string; params: unknown[] }
): Promise<{ count: number; totals: HandoverTotals }> {
	const sums = await db
		.prepare(
			`select count(*) as count,
				coalesce(sum(case when ${IS_COUNT_SQL} then 0 else amount end), 0) as amount,
				coalesce(sum(case when ${IS_COUNT_SQL} then 0 else ${DEPOSITS_AMOUNT_SQL} end), 0)
					as deposits_amount
			from cash_handovers where ${where.sql}`
		)
		.bind(...where.params)
		.first<{ count: number; amount: number; deposits_amount: number }>();
	const { count, amount, deposits_amount: depositsAmount } = sums!;
	return { count, totals: { amount, depositsAmount, total: amount + depositsAmount } };
}

export type PersonWithTab = {
	employeeId: number;
	name: string;
	balance: number;
};

type EmployeeRow = {
	id: number;
	full_name: string;
	roles: string | null;
	active: number | null;
	balance: number;
};

type PersonHolding = { row: EmployeeRow; balance: number };

const EMPLOYEES_SQL = `select employees.id, contacts.full_name, users.roles, users.active,
	${balanceSql('employees.id')} as balance
	from employees join contacts on contacts.id = employees.contact_id
	left join users on users.employee_id = employees.id`;

function toHolding(row: EmployeeRow): PersonHolding {
	return { row, balance: row.balance };
}

async function readPeopleWithTab(db: D1Database): Promise<PersonHolding[]> {
	const { results } = await db.prepare(EMPLOYEES_SQL).all<EmployeeRow>();
	const people = results.filter((row) => hasCashEnvelope(row)).map(toHolding);
	return people.sort((first, second) =>
		first.row.full_name.localeCompare(second.row.full_name, 'es')
	);
}

function isHolding({ balance }: PersonHolding): boolean {
	return 0 !== balance;
}

async function readHoldingPeople(db: D1Database): Promise<PersonHolding[]> {
	return (await readPeopleWithTab(db)).filter(isHolding);
}

function isChoosable(person: PersonHolding): boolean {
	return hasActiveCashEnvelope(person.row) || isHolding(person);
}

function toPersonWithTab({ row, balance }: PersonHolding): PersonWithTab {
	return { employeeId: row.id, name: row.full_name, balance };
}

export async function listPeopleWithTab(
	db: D1Database,
	actor: Actor | null
): Promise<PersonWithTab[]> {
	requireRole(actor, POLICIES.managesCash);
	const people = await readPeopleWithTab(db);
	return people.filter(isChoosable).map(toPersonWithTab);
}

async function readPersonHolding(
	db: D1Database,
	employeeId: number
): Promise<PersonHolding | null> {
	const row = await db
		.prepare(`${EMPLOYEES_SQL} where employees.id = ?`)
		.bind(employeeId)
		.first<EmployeeRow>();
	return null === row || !hasCashEnvelope(row) ? null : toHolding(row);
}

export async function getPersonWithTab(
	db: D1Database,
	employeeId: unknown,
	actor: Actor | null
): Promise<PersonWithTab | null> {
	requireRole(actor, POLICIES.readsCashTab);
	const id = z.coerce.number().int().positive().safeParse(employeeId);
	if (!id.success || !canReadTab(actor, id.data)) {
		return null;
	}
	const person = await readPersonHolding(db, id.data);
	return null !== person && isChoosable(person) ? toPersonWithTab(person) : null;
}

export type HandoverPerson = { employeeId: number; name: string };

export async function listHandoverPeople(
	db: D1Database,
	actor: Actor | null
): Promise<HandoverPerson[]> {
	requireRole(actor, POLICIES.managesCash);
	const [givers, receivers] = await Promise.all([
		listPeopleWithTab(db, actor),
		listReceivers(db, actor)
	]);
	const people = [...givers, ...receivers].map(({ employeeId, name }) => ({ employeeId, name }));
	const byId = new Map(people.map((person) => [person.employeeId, person]));
	return [...byId.values()].sort((first, second) => first.name.localeCompare(second.name, 'es'));
}

async function readGivers(db: D1Database, actor: Actor): Promise<PersonHolding[]> {
	const people = await readHoldingPeople(db);
	return people.filter((person) => person.row.id !== actor.employeeId);
}

export type Receiver = HandoverPerson;

export async function listReceivers(db: D1Database, actor: Actor | null): Promise<Receiver[]> {
	requireRole(actor, POLICIES.managesCash);
	const { results } = await db
		.prepare(
			`select employees.id, contacts.full_name, users.roles
			from employees join contacts on contacts.id = employees.contact_id
			join users on users.employee_id = employees.id
			where 1 = users.active`
		)
		.all<{ id: number; full_name: string; roles: string }>();
	return results
		.map((row) => ({ row, roles: parseRoles(row.roles) }))
		.filter(({ roles }) => canReceive(roles))
		.map(({ row }) => ({ employeeId: row.id, name: row.full_name }))
		.sort((first, second) => first.name.localeCompare(second.name, 'es'));
}

export type HandoverFormRead = {
	givers: PersonWithTab[];
	receivers: Receiver[] | null;
	defaultReceiver: number | null;
	giver: PersonWithTab | null;
	back: number | null;
	latestCuadres: Record<number, LatestCuadre>;
	statement: CashStatement | null;
};

const handoverFormInputSchema = z.object({
	employee_id: optional(z.coerce.number().int().positive()),
	back: optional(z.coerce.number().int().positive())
});

export async function getHandoverForm(
	db: D1Database,
	input: unknown,
	actor: Actor | null
): Promise<HandoverFormRead> {
	requireRole(actor, POLICIES.receivesHandovers);
	const typed = handoverFormInputSchema.safeParse(input);
	const asked = typed.success ? typed.data : {};
	const [givers, choices] = await Promise.all([
		readGivers(db, actor),
		readReceiverChoices(db, actor)
	]);
	const chosen = givers.find(({ row }) => row.id === asked.employee_id) ?? givers.at(0);
	const statement = undefined === chosen ? null : await buildStatement(db, chosen.row.id, actor);
	return {
		givers: givers.map(toPersonWithTab),
		...choices,
		giver: undefined === chosen ? null : toPersonWithTab(chosen),
		back: readBack(asked, chosen?.row.id),
		statement,
		latestCuadres: await readLatestCuadres(db, [chosen?.row.id, ...receiverIds(choices, actor)])
	};
}

function readBack(
	asked: { employee_id?: number; back?: number },
	chosenId: number | undefined
): number | null {
	const followsGiver = undefined !== asked.back && undefined !== asked.employee_id;
	return (followsGiver ? chosenId : asked.back) ?? null;
}

function receiverIds(
	choices: Pick<HandoverFormRead, 'receivers'>,
	actor: Actor
): (number | null)[] {
	return (choices.receivers ?? [{ employeeId: actor.employeeId }]).map(
		({ employeeId }) => employeeId
	);
}

async function readLatestCuadres(
	db: D1Database,
	candidateIds: (number | null | undefined)[]
): Promise<Record<number, LatestCuadre>> {
	const unique = [...new Set(candidateIds)].filter((employeeId) => null != employeeId);
	const lines = await Promise.all(unique.map((employeeId) => getLatestCuadre(db, employeeId)));
	return Object.fromEntries(
		unique.flatMap((employeeId, index) =>
			null === lines[index] ? [] : [[employeeId, lines[index]]]
		)
	);
}

async function readReceiverChoices(
	db: D1Database,
	actor: Actor
): Promise<Pick<HandoverFormRead, 'receivers' | 'defaultReceiver'>> {
	if (!hasAnyRole(actor, POLICIES.managesCash)) {
		return { receivers: null, defaultReceiver: null };
	}
	const receivers = await listReceivers(db, actor);
	const isReceiver = receivers.some(({ employeeId }) => employeeId === actor.employeeId);
	return { receivers, defaultReceiver: isReceiver ? actor.employeeId : null };
}

const RECEIVER_MESSAGE = 'Escoge quién recibió';

const noteSchema = z
	.string()
	.trim()
	.optional()
	.transform((value) => value || null);

const handoverSchema = z.object({
	employee_id: z.coerce.number('Escoge quién entregó').int().positive('Escoge quién entregó'),
	receiver_employee_id: optional(z.coerce.number().int().positive()),
	amount: z.string('Escribe el valor recibido').transform(parsePesos),
	handover_date: z.iso.date('Escoge la fecha'),
	note: noteSchema
});

type HandoverForm = z.output<typeof handoverSchema>;

function receiverOf(form: HandoverForm, actor: Actor): number | null {
	if (hasAnyRole(actor, POLICIES.managesCash)) {
		return form.receiver_employee_id ?? actor.employeeId;
	}
	return actor.employeeId;
}

async function readActiveRoles(db: D1Database, employeeId: number): Promise<Role[] | null> {
	const row = await db
		.prepare('select roles from users where employee_id = ? and 1 = active')
		.bind(employeeId)
		.first<{ roles: string }>();
	return null === row ? null : parseRoles(row.roles);
}

function canReceive(roles: readonly Role[]): boolean {
	return isDrawer(roles) || (holdsAnyRole(roles, POLICIES.receivesHandovers) && !isDriver(roles));
}

function isDrawer(roles: readonly Role[]): boolean {
	return holdsAnyRole(roles, POLICIES.managesCash);
}

function isDriver(roles: readonly Role[]): boolean {
	return holdsAnyRole(roles, POLICIES.driverPayments);
}

async function receiverRefusal(db: D1Database, receiverId: number): Promise<string | null> {
	const roles = await readActiveRoles(db, receiverId);
	if (null !== roles && canReceive(roles)) {
		return null;
	}
	return null !== roles && isDriver(roles)
		? 'Un conductor no recibe entregas: escoge un vendedor, el Gerente o el Administrador'
		: 'Escoge un vendedor, el Gerente o el Administrador';
}

async function checkReceiver(
	db: D1Database,
	form: HandoverForm,
	actor: Actor
): Promise<{ refusal: Refusal } | { receiverId: number }> {
	const receiverId = receiverOf(form, actor);
	if (null === receiverId) {
		return { refusal: messageRefusal(RECEIVER_MESSAGE, 'receiver_employee_id') };
	}
	const refusedReceiver = await receiverRefusal(db, receiverId);
	if (null !== refusedReceiver) {
		return { refusal: messageRefusal(refusedReceiver, 'receiver_employee_id') };
	}
	if (receiverId === form.employee_id) {
		const message = 'Quien recibe no puede ser quien entregó';
		return { refusal: messageRefusal(message, 'receiver_employee_id') };
	}
	return { receiverId };
}

function amountRefusal(form: HandoverForm): Refusal | null {
	return form.amount <= 0 ? refusal('amount', 'Escribe el valor recibido') : null;
}

export async function recordHandover(
	db: D1Database,
	input: unknown,
	actor: Actor | null
): Promise<SaveResult<{ id: number }>> {
	requireRole(actor, POLICIES.receivesHandovers);
	const form = handoverSchema.safeParse(input);
	if (!form.success) {
		return invalid(form.error);
	}
	if (!(await employeeHasTab(db, form.data.employee_id))) {
		return messageRefusal('Esa persona no tiene efectivo por entregar', 'employee_id');
	}
	const receiver = await checkReceiver(db, form.data, actor);
	if ('refusal' in receiver) {
		return receiver.refusal;
	}
	const refusedAmount = amountRefusal(form.data);
	if (null !== refusedAmount) {
		return refusedAmount;
	}
	return insertHandover(db, actor, handoverValues(form.data, receiver.receiverId));
}

function handoverStatements(db: D1Database, actor: Actor, values: Row): D1PreparedStatement[] {
	return auditedInsert(db, { table: 'cash_handovers', entityType: 'CASH_HANDOVER', actor, values });
}

async function insertHandover(
	db: D1Database,
	actor: Actor,
	values: Row
): Promise<{ ok: true; id: number }> {
	const [inserted] = await db.batch(handoverStatements(db, actor, values));
	return { ok: true, id: inserted.meta.last_row_id };
}

function handoverValues(form: HandoverForm, receiverId: number) {
	const attributes = newHandoverAttributesSchema.parse({ receiver_employee_id: receiverId });
	return {
		employee_id: form.employee_id,
		amount: form.amount,
		handover_date: form.handover_date,
		note: form.note,
		attributes: JSON.stringify(attributes)
	};
}

const countSchema = z.object({
	employee_id: z.coerce.number().int().positive(),
	counted: z
		.string('Escribe el efectivo contado')
		.regex(/\d/, 'Escribe el efectivo contado')
		.transform(parsePesos),
	note: noteSchema
});

const COUNT_DESCRIPTION = 'Cuadre de efectivo';

function differenceStatements(
	db: D1Database,
	actor: Actor,
	{ employeeId, difference }: { employeeId: number; difference: number }
): D1PreparedStatement[] {
	if (0 === difference) {
		return [];
	}
	return movementStatements(db, actor, {
		concept: 0 < difference ? 'OTHER_INCOME' : 'OTHER_EXPENSE',
		payment_method: 'CASH',
		amount: difference,
		movement_date: getTodaysDate(),
		entity_type: null,
		entity_id: null,
		attributes: { description: COUNT_DESCRIPTION, paid_by_employee_id: employeeId }
	});
}

export async function recordCount(
	db: D1Database,
	input: unknown,
	actor: Actor | null
): Promise<SaveResult<{ id: number }>> {
	requireRole(actor, POLICIES.countsCash);
	const form = countSchema.safeParse(input);
	if (!form.success) {
		return invalid(form.error);
	}
	const { employee_id: employeeId, counted, note } = form.data;
	if (!(await employeeHasTab(db, employeeId))) {
		return messageRefusal('Esa persona no tiene efectivo por entregar');
	}
	const difference = counted - (await sumBalance(db, employeeId));
	const movement = differenceStatements(db, actor, { employeeId, difference });
	const marker = handoverStatements(db, actor, {
		employee_id: employeeId,
		amount: 0,
		handover_date: getTodaysDate(),
		note,
		attributes: JSON.stringify(
			newHandoverAttributesSchema.parse({ kind: 'COUNT', counted, difference })
		)
	});
	const results = await db.batch([...movement, ...marker]);
	return { ok: true, id: results[movement.length].meta.last_row_id };
}
