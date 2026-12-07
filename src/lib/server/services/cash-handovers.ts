// Entregas de efectivo and each person's envelope: the cash a driver or Sales rep holds, payments,
// clients' deposits and money from others alike, until they hand it in. A handover isn't a cash
// movement: it moves cash from one pocket to another, so it takes no receipt number and never
// touches Caja. A cuadre resets an envelope to the cash the manager counted. Every figure belongs
// to an employee, never to a login.

import { z } from 'zod';
import { addDays, getTodaysDate, getWeekStart } from '$lib/datetime';
import { formatBalance } from '$lib/format';
import { CASH_CONCEPT_LABELS } from '$lib/labels';
import { parsePesos } from '$lib/payroll';
import { hasCashTab, holdsAnyRole, POLICIES, type Role } from '$lib/roles';
import { hasAnyRole, refusedFor, requireRole, type Actor } from '../actor';
import { auditedInsert, type Row } from '../audit';
import { invalid, messageRefusal, refusal, type Refusal, type SaveResult } from '../result';
import { optional, paginate } from '../query';
import {
	employeeHasTab,
	movementStatements,
	parseRoles,
	readMovementAttributes,
	type CashConcept
} from './cash';

// Whose tab a movement is on: fixed when it's recorded (cash's `holderOf`).
const HOLDER_SQL = `json_extract(cash_movements.attributes, '$.holder_employee_id')`;

const RECEIVER_SQL = `json_extract(cash_handovers.attributes, '$.receiver_employee_id')`;

// A cuadre's marker shares the handovers table: it's neither given nor received.
const IS_COUNT_SQL = `'COUNT' is json_extract(cash_handovers.attributes, '$.kind')`;

// What an old entrega carried in deposits: it left the giver's envelope along with the cash part.
const DEPOSITS_AMOUNT_SQL = `(select coalesce(sum(json_extract(deposit.value, '$.amount')), 0)
	from json_each(cash_handovers.attributes, '$.deposits') as deposit)`;

/** What an entrega moved from one envelope to another: its cash part and any old deposits part. */
const HANDOVER_VALUE_SQL = `(cash_handovers.amount + ${DEPOSITS_AMOUNT_SQL})`;

// A row's place in time across tables: its `CREATED` event's id, which every audited insert writes.
// A seeded row has none: it counts as recorded first on its day.
function sequenceSql(entityType: string, idSql: string): string {
	return `coalesce((select events.id from events where events.entity_type = '${entityType}'
		and events.entity_id = ${idSql} and events.action = 'CREATED'), 0)`;
}

function employeeNameSql(employeeIdSql: string): string {
	return `(select contacts.full_name from employees join contacts on contacts.id = employees.contact_id
		where employees.id = ${employeeIdSql})`;
}

// SQLite validates nothing: an entrega's JSON is checked on write and on read.
const handoverAttributesSchema = z.object({
	/** Who received it: absent on a cuadre, or the drawer before receivers were named (old rows). */
	receiver_employee_id: z.number().int().positive().optional(),
	/** Old rows only: the cash deposits it carried, each order's held amount at the time. */
	deposits: z
		.array(z.object({ order_id: z.number().int().positive(), amount: z.number().int() }))
		.default([]),
	/** A cuadre's marker, and the cash the manager counted. */
	kind: z.literal('COUNT').optional(),
	counted: z.number().int().optional()
});

// What a new entrega or cuadre writes: nothing writes deposits any more.
const newHandoverAttributesSchema = handoverAttributesSchema.omit({ deposits: true }).strict();

/**
 * «Tiene»: the cash movements on the person's tab, plus the entregas they received, less the ones
 * they gave, an old entrega's deposits included.
 */
async function sumBalance(db: D1Database, employeeId: number): Promise<number> {
	const row = await db
		.prepare(
			`select (select coalesce(sum(amount), 0) from cash_movements
					where ${HOLDER_SQL} = ?1 and payment_method = 'CASH')
				+ (select coalesce(sum(${HANDOVER_VALUE_SQL}), 0) from cash_handovers
					where ${RECEIVER_SQL} = ?1)
				- (select coalesce(sum(${HANDOVER_VALUE_SQL}), 0) from cash_handovers
					where employee_id = ?1 and not ${IS_COUNT_SQL}) as balance`
		)
		.bind(employeeId)
		.first<{ balance: number }>();
	return row!.balance;
}

/**
 * «Depósitos por devolver», the company's: the cash deposits of every order whose deposit isn't
 * given back yet, less its refunds by any method.
 */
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

/** The day the person last handed cash over, a cuadre aside: null when they never did. */
async function findLastHandoverDate(db: D1Database, employeeId: number): Promise<string | null> {
	const row = await db
		.prepare(
			`select max(handover_date) as last_date from cash_handovers
			where employee_id = ? and not ${IS_COUNT_SQL}`
		)
		.bind(employeeId)
		.first<{ last_date: string | null }>();
	return row?.last_date ?? null;
}

/**
 * Where a person's page starts: their latest entrega given or cuadre, by date, then by the order
 * they were recorded in, so a back-dated entrega closes its whole day. `counterpart` is null for
 * the drawer before receivers were named.
 */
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

/** The day of the person's latest entrega given or cuadre, where their page starts: null with none. */
export async function findAnchorDate(db: D1Database, employeeId: number): Promise<string | null> {
	return (await findAnchor(db, employeeId))?.anchor.date ?? null;
}

/** The lines of the person's page, each the sum of its rows, in the order the page shows them. */
export const STATEMENT_LINES = [
	'ORDER_PAYMENTS',
	'DEPOSITS_RECEIVED',
	'HANDOVERS_RECEIVED',
	'OTHER_INCOME',
	'DEPOSITS_RETURNED',
	'EXPENSES'
] as const;

export type StatementLineKind = (typeof STATEMENT_LINES)[number];

/** One movement or entrega received, spelled out. */
export type StatementRow = {
	/** Unique across the movements and the entregas. */
	key: string;
	date: string;
	text: string;
	amount: number;
	/** An offset of an earlier movement. */
	isCorrection: boolean;
};

export type StatementLine = {
	kind: StatementLineKind;
	total: number;
	/** It takes from «Tiene»: its label carries the «−». */
	isOutgoing: boolean;
	rows: StatementRow[];
};

const OUTGOING_LINES: readonly StatementLineKind[] = ['DEPOSITS_RETURNED', 'EXPENSES'];

// Every other concept goes out: payment refunds, carriers, payroll and expenses.
const LINE_OF_CONCEPT: Partial<Record<CashConcept, StatementLineKind>> = {
	INSTALLMENT: 'ORDER_PAYMENTS',
	CANCELLATION_FEE: 'ORDER_PAYMENTS',
	DAMAGE_CHARGE: 'ORDER_PAYMENTS',
	SECURITY_DEPOSIT: 'DEPOSITS_RECEIVED',
	OTHER_INCOME: 'OTHER_INCOME',
	DEPOSIT_REFUND: 'DEPOSITS_RETURNED'
};

// How an order's movement opens its row: «Pago del pedido #4153 – Diana Zuluaga».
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

// A null date takes every row recorded after the anchor, whatever its date.
type Since = { date: string | null; sequence: number };

/**
 * The cash movements on the person's tab and the entregas they received, after `since` (all of
 * them without it), oldest first.
 */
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
			where (?2 is null and sequence > ?3) or row_date > ?2 or (row_date = ?2 and sequence > ?3)
			order by row_date, sequence`
		)
		.bind(employeeId, null === since ? '' : since.date, since?.sequence ?? 0)
		.all<SourceRow>();
	return results;
}

function sumAmounts(rows: { amount: number }[]): number {
	return rows.reduce((total, row) => total + row.amount, 0);
}

// «Otros ingresos» shows only when it has rows; every other line always does.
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
	/** Null when the person never handed cash over nor had a cuadre: the page opens at $0. */
	anchor: StatementAnchor | null;
	/** «quedó con»: what the person held right after the anchor. */
	opening: number;
	lines: StatementLine[];
	/** «Tiene»: the opening plus every line. */
	closing: number;
	/** The company's, as guidance for what to keep aside. */
	depositsToReturn: number;
	/**
	 * Null when the actor may, else why not: «Registrar entrega», «Cuadrar», and «Ver entregas
	 * anteriores», the report.
	 */
	allows: { record: string | null; count: string | null; history: string | null };
	/** The actor's own tab: then they're never its «De», and the page speaks to them. */
	isOwn: boolean;
};

// A cuadre's count is what the person held then, so the page lists everything recorded after
// it, even dated before; an entrega's page goes by date.
function sinceAnchor(anchor: StatementAnchor, sequence: number): Since {
	return 'COUNT' === anchor.kind ? { date: null, sequence } : { date: anchor.date, sequence };
}

async function readStatement(
	db: D1Database,
	employeeId: number
): Promise<Omit<CashStatement, 'allows' | 'isOwn'>> {
	const found = await findAnchor(db, employeeId);
	const since = null === found ? null : sinceAnchor(found.anchor, found.sequence);
	const [rows, closing, depositsToReturn] = await Promise.all([
		listRowsSince(db, employeeId, since),
		sumBalance(db, employeeId),
		sumDepositsToReturn(db)
	]);
	return {
		employeeId,
		anchor: found?.anchor ?? null,
		opening: found?.counted ?? closing - sumAmounts(rows),
		lines: buildLines(rows),
		closing,
		depositsToReturn
	};
}

const employeeIdInputSchema = z.object({ employee_id: z.coerce.number().int().positive() });

/** A non-manager reads only their own tab. */
function canReadTab(actor: Actor, employeeId: number): boolean {
	return hasAnyRole(actor, POLICIES.managesCash) || actor.employeeId === employeeId;
}

/**
 * A person's page: what they were left with at their latest entrega given or cuadre, what came in
 * and went out since, line by line, and what they hold now. Null when they have no tab, or it
 * isn't the actor's to read.
 */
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

/** A page of the entregas list: it never loads the whole table. */
export const HANDOVERS_PAGE_SIZE = 20;

// The filters come from the URL: a missing or unreadable one is ignored.
const handoverListSchema = z.object({
	from: optional(z.iso.date()),
	to: optional(z.iso.date()),
	person: optional(z.coerce.number().int().positive()),
	page: z.coerce.number().int().min(1).catch(1)
});

/** A range of days, both ends included, as `YYYY-MM-DD`. */
export type DateRange = { from: string; to: string };

/** The filters as applied: the range defaulted to this week, `page` clamped. */
export type HandoverListFilters = {
	from: string;
	to: string;
	person: number | undefined;
	page: number;
};

/** One entrega in the list, whoever gave or received it. */
export type HandoverListRow = {
	id: number;
	handoverDate: string;
	giver: string;
	/** Null for the drawer before receivers were named. */
	receiver: string | null;
	/** The cash part. */
	amount: number;
	/** Old entregas only: the deposits part, and their orders. */
	depositsAmount: number;
	orderIds: number[];
	note: string | null;
};

/** Every entrega the filters match, not just the page's. */
export type HandoverTotals = { amount: number; depositsAmount: number; total: number };

export type HandoverList = {
	handovers: HandoverListRow[];
	count: number;
	pageCount: number;
	totals: HandoverTotals;
	filters: HandoverListFilters;
};

/** The Monday-to-Sunday week the entregas list shows around `date`: today's by default. */
function handoverListWeek(date: string): DateRange {
	const weekStart = getWeekStart(date);
	return { from: weekStart, to: addDays(weekStart, 6) };
}

function handoverListFilters(input: unknown): HandoverListFilters {
	const parsed = handoverListSchema.parse(input ?? {});
	const week = handoverListWeek(getTodaysDate());
	return {
		from: parsed.from ?? week.from,
		to: parsed.to ?? week.to,
		person: parsed.person,
		page: parsed.page
	};
}

// The range, and the person when chosen, as giver or receiver; never a cuadre.
function handoverListWhere({ from, to, person }: HandoverListFilters) {
	const range = {
		sql: `handover_date between ? and ? and not ${IS_COUNT_SQL}`,
		params: [from, to] as unknown[]
	};
	if (undefined === person) {
		return range;
	}
	return {
		sql: `${range.sql} and (employee_id = ? or ${RECEIVER_SQL} = ?)`,
		params: [...range.params, person, person]
	};
}

type HandoverQueryRow = {
	id: number;
	handover_date: string;
	giver: string;
	receiver: string | null;
	amount: number;
	attributes: string;
	note: string | null;
};

// An old entrega's deposits part, from its stored `attributes`.
function readHandoverDeposits(
	attributes: string
): Pick<HandoverListRow, 'depositsAmount' | 'orderIds'> {
	const { deposits } = handoverAttributesSchema.parse(JSON.parse(attributes));
	return {
		depositsAmount: sumAmounts(deposits),
		orderIds: deposits.map((deposit) => deposit.order_id)
	};
}

function toHandoverListRow(row: HandoverQueryRow): HandoverListRow {
	return {
		id: row.id,
		handoverDate: row.handover_date,
		giver: row.giver,
		receiver: row.receiver,
		amount: row.amount,
		...readHandoverDeposits(row.attributes),
		note: row.note
	};
}

/**
 * Every person's entregas in the range, newest first, one page of them, and the totals of every
 * match. An entrega a Sales rep passes on is one more row: money counts at each hop.
 */
export async function listHandovers(
	db: D1Database,
	input: unknown,
	actor: Actor | null
): Promise<HandoverList> {
	requireRole(actor, POLICIES.managesCash);
	const applied = handoverListFilters(input);
	const where = handoverListWhere(applied);
	const { count, totals } = await sumHandoverList(db, where);
	const { page, pageCount, offset } = paginate(count, applied.page, HANDOVERS_PAGE_SIZE);
	const { results } = await db
		.prepare(
			`select id, handover_date, amount, attributes, note,
				${employeeNameSql('cash_handovers.employee_id')} as giver,
				${employeeNameSql(RECEIVER_SQL)} as receiver
			from cash_handovers where ${where.sql}
			order by handover_date desc, id desc limit ? offset ?`
		)
		.bind(...where.params, HANDOVERS_PAGE_SIZE, offset)
		.all<HandoverQueryRow>();
	return {
		handovers: results.map(toHandoverListRow),
		count,
		pageCount,
		totals,
		filters: { ...applied, page }
	};
}

// How many entregas match, and their totals: every match, whatever the page.
async function sumHandoverList(
	db: D1Database,
	where: { sql: string; params: unknown[] }
): Promise<{ count: number; totals: HandoverTotals }> {
	const sums = await db
		.prepare(
			`select count(*) as count, coalesce(sum(amount), 0) as amount,
				coalesce(sum(${DEPOSITS_AMOUNT_SQL}), 0) as deposits_amount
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
	/** «Tiene». */
	balance: number;
};

type EmployeeRow = {
	id: number;
	full_name: string;
	roles: string | null;
	active: number | null;
};

// A login reassigned to a new hire leaves its old employee with no login, keeping what they hold.
function hasTab(row: EmployeeRow): boolean {
	return null === row.roles || hasCashTab(parseRoles(row.roles));
}

function isActiveTab(row: EmployeeRow): boolean {
	return null !== row.roles && 1 === row.active && hasCashTab(parseRoles(row.roles));
}

type PersonHolding = { row: EmployeeRow; balance: number };

const EMPLOYEES_SQL = `select employees.id, contacts.full_name, users.roles, users.active
	from employees join contacts on contacts.id = employees.contact_id
	left join users on users.employee_id = employees.id`;

async function readHolding(db: D1Database, row: EmployeeRow): Promise<PersonHolding> {
	return { row, balance: await sumBalance(db, row.id) };
}

// Every employee whose login takes cash, with what they hold now, by name.
async function readPeopleWithTab(db: D1Database): Promise<PersonHolding[]> {
	const { results } = await db.prepare(EMPLOYEES_SQL).all<EmployeeRow>();
	const people = await Promise.all(results.filter(hasTab).map((row) => readHolding(db, row)));
	return people.sort((first, second) =>
		first.row.full_name.localeCompare(second.row.full_name, 'es')
	);
}

function isHolding({ balance }: PersonHolding): boolean {
	return 0 !== balance;
}

// Every employee with a tab holding cash now, by name.
async function readHoldingPeople(db: D1Database): Promise<PersonHolding[]> {
	return (await readPeopleWithTab(db)).filter(isHolding);
}

// A «Persona» choice: one whose login was deactivated or went to someone else stays while they
// still hold cash, so it can still be handed in.
function isChoosable(person: PersonHolding): boolean {
	return isActiveTab(person.row) || isHolding(person);
}

function toPersonWithTab({ row, balance }: PersonHolding): PersonWithTab {
	return { employeeId: row.id, name: row.full_name, balance };
}

/**
 * The «Persona» choices: every employee whose login takes cash for the company, by name, with what
 * they hold now. One whose login was deactivated or went to someone else stays while they still
 * hold cash, so it can still be handed in.
 */
export async function listPeopleWithTab(
	db: D1Database,
	actor: Actor | null
): Promise<PersonWithTab[]> {
	requireRole(actor, POLICIES.managesCash);
	const people = await readPeopleWithTab(db);
	return people.filter(isChoosable).map(toPersonWithTab);
}

// One employee with a tab, by id, with what they hold now: null when there's none.
async function readPersonHolding(
	db: D1Database,
	employeeId: number
): Promise<PersonHolding | null> {
	const row = await db
		.prepare(`${EMPLOYEES_SQL} where employees.id = ?`)
		.bind(employeeId)
		.first<EmployeeRow>();
	return null === row || !hasTab(row) ? null : readHolding(db, row);
}

/**
 * One «Persona» choice, by employee id (from the URL): null when they aren't one, or aren't the
 * actor's to read.
 */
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

/** Someone who gives or receives entregas. */
export type HandoverPerson = { employeeId: number; name: string };

/** The entregas list's «Persona»: whoever can give or receive an entrega, once each, by name. */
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

/** A row of `/efectivo`: what the person holds, and the day they last handed cash over. */
export type HoldingRow = PersonWithTab & { lastHandoverDate: string | null };

export type HoldingTable = {
	/** The company's «Depósitos por devolver», once for the whole table. */
	depositsToReturn: number;
	people: HoldingRow[];
	/** «Registrar entrega»: null when the actor can record one, else why not. */
	allows: { record: string | null };
};

async function toHoldingRow(db: D1Database, person: PersonHolding): Promise<HoldingRow> {
	return {
		...toPersonWithTab(person),
		lastHandoverDate: await findLastHandoverDate(db, person.row.id)
	};
}

/**
 * The table of `/efectivo`: for the drawer, whoever holds cash now, by name, those at zero aside;
 * for anyone else, exactly their own row, holding or not. With «Depósitos por devolver» on top.
 */
export async function listHoldingPeople(
	db: D1Database,
	actor: Actor | null
): Promise<HoldingTable> {
	requireRole(actor, POLICIES.readsCashTab);
	const [holdings, depositsToReturn] = await Promise.all([
		readTableRows(db, actor),
		sumDepositsToReturn(db)
	]);
	return {
		depositsToReturn,
		people: await Promise.all(holdings.map((person) => toHoldingRow(db, person))),
		allows: { record: refusedFor(actor, POLICIES.receivesHandovers, null) }
	};
}

async function readTableRows(db: D1Database, actor: Actor): Promise<PersonHolding[]> {
	if (hasAnyRole(actor, POLICIES.managesCash)) {
		return readHoldingPeople(db);
	}
	const own = null === actor.employeeId ? null : await readPersonHolding(db, actor.employeeId);
	return null === own ? [] : [own];
}

/**
 * «De»: the drivers and Sales reps holding cash, by name, the actor aside: a Sales rep receives
 * from anyone but herself.
 */
async function readGivers(db: D1Database, actor: Actor): Promise<PersonHolding[]> {
	const people = await readHoldingPeople(db);
	return people.filter((person) => person.row.id !== actor.employeeId);
}

/** An «A» choice: the drawer (a manager or admin) or a Sales rep. */
export type Receiver = HandoverPerson;

/** «A»: the employees whose active login receives entregas, by name. */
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

/** «Registrar entrega»: «De», «A» (null for a Sales rep, who receives her own) and the giver. */
export type HandoverFormRead = {
	givers: PersonWithTab[];
	receivers: Receiver[] | null;
	/** Where «A» starts: the manager or admin themselves when they're on payroll. */
	defaultReceiver: number | null;
	/** Null when nobody holds anything. */
	giver: PersonWithTab | null;
	/** The company's, as guidance for what the giver keeps aside. */
	depositsToReturn: number;
	/** The statement saving returns to, by employee id; null for `/efectivo`. */
	back: number | null;
};

// The giver and where to go back come from the URL: missing or unreadable, each takes its default.
const handoverFormInputSchema = z.object({
	employee_id: optional(z.coerce.number().int().positive()),
	back: optional(z.coerce.number().int().positive())
});

/**
 * The entrega form: «De», and for the drawer «A» with where it starts; the giver asked for when
 * they're a «De» choice, else the first, with what they hold now. Opened from a statement
 * (`back`), going back follows the giver once one is asked for, so saving lands on the current
 * giver's statement; opened from `/efectivo`, it stays there.
 */
export async function getHandoverForm(
	db: D1Database,
	input: unknown,
	actor: Actor | null
): Promise<HandoverFormRead> {
	requireRole(actor, POLICIES.receivesHandovers);
	const typed = handoverFormInputSchema.safeParse(input);
	const asked = typed.success ? typed.data : {};
	const [givers, choices, depositsToReturn] = await Promise.all([
		readGivers(db, actor),
		readReceiverChoices(db, actor),
		sumDepositsToReturn(db)
	]);
	const chosen = givers.find(({ row }) => row.id === asked.employee_id) ?? givers.at(0);
	const followsGiver = undefined !== asked.back && undefined !== asked.employee_id;
	return {
		givers: givers.map(toPersonWithTab),
		...choices,
		giver: undefined === chosen ? null : toPersonWithTab(chosen),
		depositsToReturn,
		back: (followsGiver ? chosen?.row.id : asked.back) ?? null
	};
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

// «De», «A», «Monto», «Fecha» and «Nota (opcional)», as text.
const handoverSchema = z.object({
	employee_id: z.coerce.number('Escoge quién entregó').int().positive('Escoge quién entregó'),
	receiver_employee_id: optional(z.coerce.number().int().positive()),
	amount: z.string('Escribe el valor recibido').transform(parsePesos),
	handover_date: z.iso.date('Escoge la fecha'),
	note: noteSchema
});

type HandoverForm = z.output<typeof handoverSchema>;

/** Who receives: whoever the drawer names, else the actor, a Sales rep receiving their own. */
function receiverOf(form: HandoverForm, actor: Actor): number | null {
	if (hasAnyRole(actor, POLICIES.managesCash)) {
		return form.receiver_employee_id ?? actor.employeeId;
	}
	return actor.employeeId;
}

/** The roles of the employee's active login: null when they have none. */
async function readActiveRoles(db: D1Database, employeeId: number): Promise<Role[] | null> {
	const row = await db
		.prepare('select roles from users where employee_id = ? and 1 = active')
		.bind(employeeId)
		.first<{ roles: string }>();
	return null === row ? null : parseRoles(row.roles);
}

/** A receiver: the drawer, or a Sales rep who isn't also a driver. */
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

/** Who receives, checked: someone who may, and not the giver. */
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

/** Why the giver can't hand over `amount`: nothing, or more than they hold. */
async function amountRefusal(db: D1Database, form: HandoverForm): Promise<Refusal | null> {
	if (form.amount <= 0) {
		return refusal('amount', 'Escribe el valor recibido');
	}
	const balance = await sumBalance(db, form.employee_id);
	return balance < form.amount
		? refusal('amount', `Supera lo que tiene: ${formatBalance(balance)}`)
		: null;
}

/**
 * Records an entrega de efectivo: cash from the giver's envelope, more than $0 and up to what they
 * hold, to the receiver: a Sales rep's envelope, or the drawer. The drawer names the receiver, a
 * Sales rep receives their own.
 */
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
	const refusedAmount = await amountRefusal(db, form.data);
	if (null !== refusedAmount) {
		return refusedAmount;
	}
	return insertHandover(db, actor, handoverValues(form.data, receiver.receiverId));
}

// An entrega's row, or a cuadre's marker, with its `CREATED` event.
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

// «Efectivo contado» and «Nota (opcional)», as text, for one person.
const countSchema = z.object({
	employee_id: z.coerce.number().int().positive(),
	counted: z
		.string('Escribe el efectivo contado')
		.regex(/\d/, 'Escribe el efectivo contado')
		.transform(parsePesos),
	note: noteSchema
});

const COUNT_DESCRIPTION = 'Cuadre de efectivo';

// The difference as a movement on the person's tab, so Caja and the envelope both read it.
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

/**
 * Records a cuadre: the manager counted the person's cash. The difference with «Tiene» becomes an
 * «Otro ingreso» or «Otro egreso» on their tab, then a marker the person's page opens on, so it
 * reads «quedó con» the counted cash.
 */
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
		attributes: JSON.stringify(newHandoverAttributesSchema.parse({ kind: 'COUNT', counted }))
	});
	// The marker goes last: the page opens after it, so the difference is in «quedó con».
	const results = await db.batch([...movement, ...marker]);
	return { ok: true, id: results[movement.length].meta.last_row_id };
}
