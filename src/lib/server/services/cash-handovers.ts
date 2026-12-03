// Entregas de efectivo, each person's Efectivo por entregar and their Depósitos de clientes: the cash a
// driver or Sales rep holds for the company, and the clients' cash deposits they hold to give back.
// A handover isn't a cash movement: it moves cash from one pocket to another, so it takes no receipt
// number and never touches Caja. Every figure belongs to an employee, never to a login.

import { z } from 'zod';
import { addDays, getTodaysDate, getWeekStart } from '$lib/datetime';
import { RETAINED_FROM_DEPOSIT } from '$lib/orders';
import { parsePesos } from '$lib/payroll';
import { formatBalance } from '$lib/format';
import { hasCashTab, holdsAnyRole, POLICIES, type Role } from '$lib/roles';
import { hasAnyRole, refusedFor, requireRole, type Actor } from '../actor';
import { auditedInsert, auditedUpdate } from '../audit';
import { invalid, messageRefusal, refusal, type Refusal, type SaveResult } from '../result';
import { optional, paginate } from '../query';
import {
	employeeHasTab,
	parseRoles,
	readMovementAttributes,
	type CashConcept,
	type PaymentMethod
} from './cash';

/**
 * From this date on, cash security deposits and their refunds leave Efectivo por entregar for
 * Depósitos de clientes. Before it they keep the old rule: on the collector's tab, refunded by the drawer.
 */
export const DEPOSITS_CUTOVER = '2026-12-07';

// Whose tab a movement is on: fixed when it's recorded (cash's `holderOf`).
const HOLDER_SQL = `json_extract(cash_movements.attributes, '$.holder_employee_id')`;

// Over an order's id: it took a deposit before the cutover, so its deposit stays on the old rule.
function isUntrackedOrderSql(orderIdSql: string): string {
	return `exists (select 1 from cash_movements as early where early.entity_type = 'ORDER'
		and early.entity_id = ${orderIdSql} and early.concept = 'SECURITY_DEPOSIT'
		and early.movement_date < '${DEPOSITS_CUTOVER}')`;
}

// An order's deposit or deposit refund tracked order by order, not on the tab: a refund or offset
// follows its deposit's side of the cutover, whatever its own date.
const TRACKED_DEPOSIT_SQL = `(cash_movements.entity_type = 'ORDER'
	and cash_movements.concept in ('SECURITY_DEPOSIT', 'DEPOSIT_REFUND')
	and not ${isUntrackedOrderSql('cash_movements.entity_id')})`;

const DRAWER_ROLES_SQL = POLICIES.managesCash.map((role) => `'${role}'`).join(', ');

// An employee, as a holder: null when their login is the drawer's (a manager or admin).
function holderSql(employeeSql: string): string {
	return `case when exists (select 1 from users, json_each(users.roles)
		where users.employee_id = ${employeeSql} and json_each.value in (${DRAWER_ROLES_SQL}))
	then null else ${employeeSql} end`;
}

// A row's place in time across tables: its `CREATED` event's id, which every audited insert writes.
function sequenceSql(entityType: string, idSql: string): string {
	return `(select events.id from events where events.entity_type = '${entityType}'
		and events.entity_id = ${idSql} and events.action = 'CREATED')`;
}

/**
 * `and` a bound on `dateSql`: on or before the date in `asOfParameter` (a placeholder the caller
 * binds), when that's given and not null. Without it, all time.
 */
function onOrBeforeSql(dateSql: string, asOfParameter?: string): string {
	return undefined === asOfParameter
		? ''
		: `and (${asOfParameter} is null or ${dateSql} <= ${asOfParameter})`;
}

/**
 * The tracked deposit movements, each with its `sequence`, and `holder_changes`: every time an
 * order's deposit changed hands, to whoever recorded a cash deposit or received it in an entrega.
 * `orderFilter` narrows the movements read, its `?` bound by the caller; `asOfParameter` bounds the
 * movements and entregas read by date (see `onOrBeforeSql`).
 */
function depositsCte(orderFilter: string, asOfParameter?: string): string {
	return `with deposit_movements as (
		select cash_movements.id, cash_movements.entity_id as order_id, cash_movements.concept,
			cash_movements.payment_method, cash_movements.amount, cash_movements.attributes,
			${sequenceSql('CASH_MOVEMENT', 'cash_movements.id')} as sequence
		from cash_movements where ${TRACKED_DEPOSIT_SQL} ${orderFilter}
			${onOrBeforeSql('cash_movements.movement_date', asOfParameter)}
	), holder_changes as (
		select order_id, json_extract(attributes, '$.holder_employee_id') as holder, sequence
		from deposit_movements
		where 'SECURITY_DEPOSIT' = concept and 'CASH' = payment_method and 0 < amount
		union all
		select json_extract(deposit.value, '$.order_id'),
			json_extract(cash_handovers.attributes, '$.receiver_employee_id'),
			${sequenceSql('CASH_HANDOVER', 'cash_handovers.id')}
		from cash_handovers, json_each(cash_handovers.attributes, '$.deposits') as deposit
		where json_extract(deposit.value, '$.order_id') in (select order_id from deposit_movements)
			${onOrBeforeSql('cash_handovers.handover_date', asOfParameter)}
	)`;
}

// Who held the order's deposit just before `sequence`: the latest change before it.
function holderBeforeSql(orderIdSql: string, sequenceBound: string): string {
	return `(select holder from holder_changes where holder_changes.order_id = ${orderIdSql}
		${sequenceBound} order by holder_changes.sequence desc limit 1)`;
}

/**
 * Each order whose cash deposit is tracked: `held`, its cash deposits less every refund, in cash,
 * by transfer or kept, and `holder_employee_id`, whoever holds it now, null when that's the drawer
 * (a manager or admin, or a login with no employee). `orderFilter` narrows the movements read, its
 * `?` bound by the caller; `asOfParameter` reads them as of a date (see `onOrBeforeSql`).
 */
function holdingsSql(orderFilter = '', asOfParameter?: string): string {
	return `${depositsCte(orderFilter, asOfParameter)}, holdings as (
		select order_id,
			sum(case when 'DEPOSIT_REFUND' = concept or 'CASH' = payment_method then amount else 0 end) as held,
			${holderBeforeSql('deposit_movements.order_id', '')} as holder
		from deposit_movements group by order_id
		having max('SECURITY_DEPOSIT' = concept and 'CASH' = payment_method and 0 < amount)
	)
	select order_id, held, ${holderSql('holdings.holder')} as holder_employee_id from holdings`;
}

/**
 * What was refunded of each tracked deposit other than in cash, by its movement's `id`, now the
 * company's cash: `kept`, in the pocket of `holder_employee_id`, whoever held the deposit then (null,
 * the drawer). `asOfParameter` reads it as of a date (see `onOrBeforeSql`).
 */
function keptSql(asOfParameter?: string): string {
	return `${depositsCte('', asOfParameter)}, kept as (
		select id, -amount as kept,
			${holderBeforeSql('deposit_movements.order_id', 'and holder_changes.sequence < deposit_movements.sequence')} as holder
		from deposit_movements where 'DEPOSIT_REFUND' = concept and 'CASH' <> payment_method
	)
	select id, kept, ${holderSql('kept.holder')} as holder_employee_id from kept`;
}

// SQLite validates nothing: an entrega's JSON is checked on write.
const handoverAttributesSchema = z.object({
	/** Who received it: absent, a login with no employee received it into the drawer (old rows). */
	receiver_employee_id: z.number().int().positive().optional(),
	/** The cash deposits it carried, each order's held amount at the time. */
	deposits: z
		.array(z.object({ order_id: z.number().int().positive(), amount: z.number().int() }))
		.default([])
});

/** A range of days, both ends included, as `YYYY-MM-DD`. */
export type DateRange = { from: string; to: string };

// The range comes from the URL: missing or unreadable, an end is today.
const statementInputSchema = z.object({
	employee_id: z.coerce.number().int().positive(),
	from: optional(z.iso.date()),
	to: optional(z.iso.date())
});

/** A deposit refunded by transfer, retained from the deposit, or by any other means. */
export type KeptAs = 'TRANSFER' | 'RETAINED' | 'OTHER';

export type StatementMovement = {
	id: number;
	concept: CashConcept;
	paymentMethod: PaymentMethod;
	amount: number;
	movementDate: string;
	receiptNumber: number;
	/**
	 * What it adds to Efectivo por entregar, null when it doesn't count: a transfer is in the bank, a
	 * cash deposit in Depósitos de clientes. A deposit refunded other than in cash counts the
	 * opposite of its amount, the deposit become company cash, only for whoever held it then.
	 */
	counted: number | null;
	/** How a deposit refund counted that way left the deposit with its holder. */
	keptAs: KeptAs | null;
	/** A deposit or refund of an order whose deposit is tracked (taken from the cutover on): it counts in Depósitos de clientes instead. */
	isDeposit: boolean;
	/** What a movement with no order or cuenta de cobro was for. */
	description: string | null;
	recordedBy: string;
	/** A correction's original: the receipt it offsets, named by its amount's sign. */
	corrects: { receiptNumber: number; amount: number } | null;
};

/**
 * The movements of one order, or of one cuenta de cobro, newest first. A movement with neither (an
 * expense paid out of the tab) is a group of its own, with its offset.
 */
export type StatementGroup = {
	orderId: number | null;
	receivableId: number | null;
	movements: StatementMovement[];
};

/** One of the person's entregas, given or received. */
export type Handover = {
	id: number;
	/** The cash part. */
	amount: number;
	/** The deposits part, and their orders. */
	depositsAmount: number;
	orderIds: number[];
	handoverDate: string;
	/** Received by the person, rather than given. */
	isReceived: boolean;
	/** Who gave it, or who received it; null for the drawer before receivers were named. */
	counterpart: string | null;
	note: string | null;
	recordedBy: string;
};

/** One order's cash deposit the person holds, to give back to its client. */
export type HeldDeposit = { orderId: number; clientName: string; amount: number };

export type CashStatement = {
	employeeId: number;
	/** All-time, whatever the range. */
	pending: number;
	/** All-time, by order, and their sum. */
	deposits: HeldDeposit[];
	depositsHeld: number;
	range: DateRange;
	groups: StatementGroup[];
	handovers: Handover[];
	breakdown: StatementBreakdown;
	/** «Registrar entrega»: null when the actor can record one, else why not. */
	allows: { record: string | null };
	/** The actor's own tab: then they're never its «De». */
	isOwn: boolean;
};

/**
 * How Efectivo por entregar went across the range: what the person held the day before Desde, what
 * the movements and the entregas added, and what they held at its close. `closingDate` is Hasta when
 * it's before today, null when the close is today's Por entregar.
 */
export type StatementBreakdown = {
	openingDate: string;
	opening: number;
	movements: number;
	handovers: number;
	closing: number;
	closingDate: string | null;
};

/** Whose tab, and the dates its movements and handovers are read between. */
type StatementQuery = DateRange & { employeeId: number };

/**
 * Efectivo por entregar: the cash movements on the person's tab, tracked deposits aside, plus the
 * deposits they hold that became the company's, plus the cash received in entregas, less the cash
 * they handed over. Now, or as it closed on `asOf`: only the movements and entregas dated up to it.
 */
async function sumPending(db: D1Database, employeeId: number, asOf?: string): Promise<number> {
	const row = await db
		.prepare(
			`select (select coalesce(sum(amount), 0) from cash_movements
					where ${HOLDER_SQL} = ?1 and payment_method = 'CASH' and not ${TRACKED_DEPOSIT_SQL}
						${onOrBeforeSql('movement_date', '?2')})
				+ (select coalesce(sum(kept), 0) from (${keptSql('?2')}) where holder_employee_id = ?1)
				+ (select coalesce(sum(amount), 0) from cash_handovers
					where json_extract(attributes, '$.receiver_employee_id') = ?1
						${onOrBeforeSql('handover_date', '?2')})
				- (select coalesce(sum(amount), 0) from cash_handovers
					where employee_id = ?1 ${onOrBeforeSql('handover_date', '?2')}) as pending`
		)
		.bind(employeeId, asOf ?? null)
		.first<{ pending: number }>();
	return row!.pending;
}

/** Depósitos de clientes, by order. Now, or as they closed on `asOf`, like `sumPending`. */
async function listHeldDeposits(
	db: D1Database,
	employeeId: number,
	asOf?: string
): Promise<HeldDeposit[]> {
	const { results } = await db
		.prepare(
			`select holdings.order_id, holdings.held,
				json_extract(orders.client_attributes, '$.name') as client_name
			from (${holdingsSql('', '?2')}) as holdings join orders on orders.id = holdings.order_id
			where holdings.holder_employee_id = ?1 and 0 < holdings.held
			order by holdings.order_id`
		)
		.bind(employeeId, asOf ?? null)
		.all<{ order_id: number; held: number; client_name: string }>();
	return results.map((row) => ({
		orderId: row.order_id,
		clientName: row.client_name,
		amount: row.held
	}));
}

function sumDeposits(deposits: { amount: number }[]): number {
	return deposits.reduce((total, deposit) => total + deposit.amount, 0);
}

/** Who holds an order's cash deposit: nobody tracks one taken before the cutover. */
export type DepositHolder =
	| { kind: 'untracked' }
	| { kind: 'drawer' }
	| { kind: 'employee'; employeeId: number; name: string };

/** Whose pocket the order's tracked cash deposit is in, as the refund rule reads it. */
export async function findDepositHolder(db: D1Database, orderId: number): Promise<DepositHolder> {
	const row = await db
		.prepare(
			`select holdings.holder_employee_id, contacts.full_name
			from (${holdingsSql('and cash_movements.entity_id = ?')}) as holdings
			left join employees on employees.id = holdings.holder_employee_id
			left join contacts on contacts.id = employees.contact_id`
		)
		.bind(orderId)
		.first<{ holder_employee_id: number | null; full_name: string | null }>();
	if (null === row) {
		return { kind: 'untracked' };
	}
	return null === row.holder_employee_id
		? { kind: 'drawer' }
		: { kind: 'employee', employeeId: row.holder_employee_id, name: row.full_name ?? '' };
}

type MovementRow = {
	id: number;
	concept: CashConcept;
	payment_method: PaymentMethod;
	amount: number;
	movement_date: string;
	receipt_number: number;
	entity_type: string | null;
	entity_id: number | null;
	reverses_id: number | null;
	attributes: string;
	created_by: string;
	is_deposit: number;
	is_kept: number;
	corrected_receipt_number: number | null;
	corrected_amount: number | null;
};

// The movements on the person's tab, and the deposits refunded other than in cash while they held
// them, whoever recorded the refund: those are their company cash, read as of Hasta like the breakdown.
async function listGroups(
	db: D1Database,
	{ employeeId, from, to }: StatementQuery
): Promise<StatementGroup[]> {
	const keptByPerson = `cash_movements.id in (select id from (${keptSql('?3')}) where holder_employee_id = ?1)`;
	const { results } = await db
		.prepare(
			`select id, concept, payment_method, amount, movement_date, receipt_number, entity_type,
				entity_id, reverses_id, attributes, created_by, ${TRACKED_DEPOSIT_SQL} as is_deposit,
				${keptByPerson} as is_kept,
				(select original.receipt_number from cash_movements as original
					where original.id = cash_movements.reverses_id) as corrected_receipt_number,
				(select original.amount from cash_movements as original
					where original.id = cash_movements.reverses_id) as corrected_amount
			from cash_movements
			where (${HOLDER_SQL} = ?1 or ${keptByPerson}) and movement_date between ?2 and ?3
			order by movement_date desc, id desc`
		)
		.bind(employeeId, from, to)
		.all<MovementRow>();
	return groupByEntity(results);
}

// A cuenta de cobro's payment, across its orders, is one group; any other movement of an order
// shares the order's; a standalone one shares its offset's.
function groupKey(row: MovementRow, receivableId: number | null): string {
	if (null !== receivableId) {
		return `RECEIVABLE:${receivableId}`;
	}
	return null === row.entity_type
		? `movement:${row.reverses_id ?? row.id}`
		: `${row.entity_type}:${row.entity_id}`;
}

function groupByEntity(rows: MovementRow[]): StatementGroup[] {
	const groups = new Map<string, StatementGroup>();
	for (const row of rows) {
		const attributes = readMovementAttributes(row.attributes);
		const receivableId = attributes.receivable_id ?? null;
		const key = groupKey(row, receivableId);
		const group = groups.get(key) ?? {
			orderId: null === receivableId && 'ORDER' === row.entity_type ? row.entity_id : null,
			receivableId,
			movements: []
		};
		group.movements.push(toStatementMovement(row, attributes));
		groups.set(key, group);
	}
	return [...groups.values()];
}

// Cash counts as it is; a deposit refunded other than in cash, the opposite of its amount.
function countedOf(row: MovementRow): number | null {
	if (1 === row.is_kept) {
		return -row.amount;
	}
	return 'CASH' === row.payment_method && 0 === row.is_deposit ? row.amount : null;
}

function keptAsOf(row: MovementRow, otherMethod: string | undefined): KeptAs | null {
	if (1 !== row.is_kept) {
		return null;
	}
	if ('TRANSFER' === row.payment_method) {
		return 'TRANSFER';
	}
	return RETAINED_FROM_DEPOSIT === otherMethod ? 'RETAINED' : 'OTHER';
}

function toStatementMovement(
	row: MovementRow,
	attributes: ReturnType<typeof readMovementAttributes>
): StatementMovement {
	return {
		id: row.id,
		concept: row.concept,
		paymentMethod: row.payment_method,
		amount: row.amount,
		movementDate: row.movement_date,
		receiptNumber: row.receipt_number,
		counted: countedOf(row),
		keptAs: keptAsOf(row, attributes.other_method),
		isDeposit: 1 === row.is_deposit,
		description: attributes.description ?? null,
		recordedBy: row.created_by,
		corrects:
			null === row.corrected_receipt_number || null === row.corrected_amount
				? null
				: { receiptNumber: row.corrected_receipt_number, amount: row.corrected_amount }
	};
}

const RECEIVER_SQL = `json_extract(cash_handovers.attributes, '$.receiver_employee_id')`;

function employeeNameSql(employeeIdSql: string): string {
	return `(select contacts.full_name from employees join contacts on contacts.id = employees.contact_id
		where employees.id = ${employeeIdSql})`;
}

async function listPersonHandovers(
	db: D1Database,
	{ employeeId, from, to }: StatementQuery
): Promise<Handover[]> {
	const { results } = await db
		.prepare(
			`select id, amount, handover_date, note, created_by, attributes,
				${RECEIVER_SQL} = ?1 as is_received,
				case when ${RECEIVER_SQL} = ?1 then ${employeeNameSql('cash_handovers.employee_id')}
					else ${employeeNameSql(RECEIVER_SQL)} end as counterpart
			from cash_handovers
			where (employee_id = ?1 or ${RECEIVER_SQL} = ?1) and handover_date between ?2 and ?3
			order by handover_date desc, id desc`
		)
		.bind(employeeId, from, to)
		.all<HandoverRow>();
	return results.map(toHandover);
}

type HandoverRow = {
	id: number;
	amount: number;
	handover_date: string;
	note: string | null;
	created_by: string;
	attributes: string;
	is_received: number;
	counterpart: string | null;
};

// An entrega's deposits part, from its stored `attributes`.
function readHandoverDeposits(attributes: string): Pick<Handover, 'depositsAmount' | 'orderIds'> {
	const { deposits } = handoverAttributesSchema.parse(JSON.parse(attributes));
	return {
		depositsAmount: sumDeposits(deposits),
		orderIds: deposits.map((deposit) => deposit.order_id)
	};
}

function toHandover(row: HandoverRow): Handover {
	return {
		id: row.id,
		amount: row.amount,
		...readHandoverDeposits(row.attributes),
		handoverDate: row.handover_date,
		isReceived: 1 === row.is_received,
		counterpart: row.counterpart,
		note: row.note,
		recordedBy: row.created_by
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
	/** The deposits part, and their orders. */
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

const DEPOSITS_AMOUNT_SQL = `(select coalesce(sum(json_extract(deposit.value, '$.amount')), 0)
	from json_each(cash_handovers.attributes, '$.deposits') as deposit)`;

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

// The range, and the person when chosen, as giver or receiver.
function handoverListWhere({ from, to, person }: HandoverListFilters) {
	const range = { sql: 'handover_date between ? and ?', params: [from, to] as unknown[] };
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

/** A non-manager reads only their own tab. */
function canReadTab(actor: Actor, employeeId: number): boolean {
	return hasAnyRole(actor, POLICIES.managesCash) || actor.employeeId === employeeId;
}

export type PersonWithTab = {
	employeeId: number;
	name: string;
	pending: number;
	depositsHeld: number;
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

type PersonHolding = { row: EmployeeRow; pending: number; deposits: HeldDeposit[] };

const EMPLOYEES_SQL = `select employees.id, contacts.full_name, users.roles, users.active
	from employees join contacts on contacts.id = employees.contact_id
	left join users on users.employee_id = employees.id`;

async function readHolding(db: D1Database, row: EmployeeRow): Promise<PersonHolding> {
	const [pending, deposits] = await Promise.all([
		sumPending(db, row.id),
		listHeldDeposits(db, row.id)
	]);
	return { row, pending, deposits };
}

// Every employee whose login takes cash, with what they hold now, by name.
async function readPeopleWithTab(db: D1Database): Promise<PersonHolding[]> {
	const { results } = await db.prepare(EMPLOYEES_SQL).all<EmployeeRow>();
	const people = await Promise.all(results.filter(hasTab).map((row) => readHolding(db, row)));
	return people.sort((first, second) =>
		first.row.full_name.localeCompare(second.row.full_name, 'es')
	);
}

function isHolding({ pending, deposits }: PersonHolding): boolean {
	return 0 !== pending || 0 < deposits.length;
}

// Every employee with a tab holding cash or deposits now, by name.
async function readHoldingPeople(db: D1Database): Promise<PersonHolding[]> {
	return (await readPeopleWithTab(db)).filter(isHolding);
}

// A «Persona» choice: one whose login was deactivated or went to someone else stays while they
// still hold cash or deposits, so it can still be handed in.
function isChoosable(person: PersonHolding): boolean {
	return isActiveTab(person.row) || isHolding(person);
}

function toPersonWithTab({ row, pending, deposits }: PersonHolding): PersonWithTab {
	return { employeeId: row.id, name: row.full_name, pending, depositsHeld: sumDeposits(deposits) };
}

/**
 * The «Persona» choices: every employee whose login takes cash for the company, by name, with what
 * they hold now. One whose login was deactivated or went to someone else stays while they still
 * hold cash or deposits, so it can still be handed in.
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

/** The entregas list's «Persona»: whoever can give or receive an entrega, once each, by name. */
export async function listHandoverPeople(db: D1Database, actor: Actor | null): Promise<Receiver[]> {
	requireRole(actor, POLICIES.managesCash);
	const [givers, receivers] = await Promise.all([
		listPeopleWithTab(db, actor),
		listReceivers(db, actor)
	]);
	const people = [...givers, ...receivers].map(({ employeeId, name }) => ({ employeeId, name }));
	const byId = new Map(people.map((person) => [person.employeeId, person]));
	return [...byId.values()].sort((first, second) => first.name.localeCompare(second.name, 'es'));
}

/** A row of `/efectivo`: what the person holds, and its Total. */
export type HoldingRow = PersonWithTab & { total: number };

export type HoldingTotals = { pending: number; depositsHeld: number; total: number };

export type HoldingTable = {
	people: HoldingRow[];
	/** What the rows add up to. */
	totals: HoldingTotals;
	/** «Registrar entrega»: null when the actor can record one, else why not. */
	allows: { record: string | null };
};

function toHoldingRow(person: PersonHolding): HoldingRow {
	const row = toPersonWithTab(person);
	return { ...row, total: row.pending + row.depositsHeld };
}

/**
 * The table of `/efectivo`: for the drawer, whoever holds cash or deposits now, by name, those at
 * zero aside; for anyone else, exactly their own row, holding or not. With the rows' totals.
 */
export async function listHoldingPeople(
	db: D1Database,
	actor: Actor | null
): Promise<HoldingTable> {
	requireRole(actor, POLICIES.readsCashTab);
	const people = (await readTableRows(db, actor)).map(toHoldingRow);
	const sumOf = (pick: (row: HoldingRow) => number): number =>
		people.reduce((sum, row) => sum + pick(row), 0);
	return {
		people,
		totals: {
			pending: sumOf(({ pending }) => pending),
			depositsHeld: sumOf(({ depositsHeld }) => depositsHeld),
			total: sumOf(({ total }) => total)
		},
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
 * «De»: the drivers and Sales reps holding cash or deposits, by name, the actor aside: a Sales
 * rep receives from anyone but herself.
 */
async function readGivers(db: D1Database, actor: Actor): Promise<PersonHolding[]> {
	const people = await readHoldingPeople(db);
	return people.filter((person) => person.row.id !== actor.employeeId);
}

export type Receiver = { employeeId: number; name: string };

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
		.filter((row) => canReceive(parseRoles(row.roles)))
		.map((row) => ({ employeeId: row.id, name: row.full_name }))
		.sort((first, second) => first.name.localeCompare(second.name, 'es'));
}

/** One deposit the giver holds, and whether it came into their hands in the form's range. */
export type RangeDeposit = HeldDeposit & { isInRange: boolean };

/** The chosen giver: what they hold in all, and what the envelope should hold for the range. */
export type HandoverGiver = PersonWithTab & {
	/** All-time, by order: those that came into their hands in the range flagged, to start ticked. */
	deposits: RangeDeposit[];
	range: DateRange;
	/** Their Efectivo por entregar as it closed on `to`, less as it closed the day before `from`. */
	rangeCash: number;
	/** The flagged deposits' sum. */
	rangeDeposits: number;
	/** «Monto»'s start: `rangeCash`, between $0 and their Efectivo por entregar. */
	startingAmount: number;
};

/** «Registrar entrega»: «De», «A» (null for a Sales rep, who receives her own) and the giver. */
export type HandoverFormRead = {
	givers: PersonWithTab[];
	receivers: Receiver[] | null;
	/** Where «A» starts: the manager or admin themselves when they're on payroll. */
	defaultReceiver: number | null;
	/** Null when nobody holds anything. */
	giver: HandoverGiver | null;
	/** The statement saving returns to, by employee id; null for `/efectivo`. */
	back: number | null;
};

// The giver, the range and where to go back come from the URL: missing or unreadable, each takes
// its default.
const handoverFormInputSchema = z.object({
	employee_id: optional(z.coerce.number().int().positive()),
	from: optional(z.iso.date()),
	to: optional(z.iso.date()),
	back: optional(z.coerce.number().int().positive())
});

/**
 * The entrega form: «De», and for the drawer «A» with where it starts; the giver asked for when
 * they're a «De» choice, else the first, with the range applied. A missing Desde is the day of
 * their last entrega given, or with none, the start of their statement's opening range; a missing
 * Hasta, today. Opened from a statement (`back`), going back follows the giver once one is asked
 * for, so saving lands on the current giver's statement; opened from `/efectivo`, it stays there.
 */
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
	const followsGiver = undefined !== asked.back && undefined !== asked.employee_id;
	return {
		givers: givers.map(toPersonWithTab),
		...choices,
		giver: undefined === chosen ? null : await readGiver(db, chosen, asked),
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

async function readGiver(
	db: D1Database,
	person: PersonHolding,
	asked: Partial<DateRange>
): Promise<HandoverGiver> {
	const employeeId = person.row.id;
	const range: DateRange = {
		from: asked.from ?? (await defaultFrom(db, employeeId)),
		to: asked.to ?? getTodaysDate()
	};
	const dayBefore = addDays(range.from, -1);
	const [closing, opening, heldBefore] = await Promise.all([
		sumPending(db, employeeId, range.to),
		sumPending(db, employeeId, dayBefore),
		listHeldDeposits(db, employeeId, dayBefore)
	]);
	const deposits = person.deposits.map((deposit) => ({
		...deposit,
		isInRange: !heldBefore.some(({ orderId }) => orderId === deposit.orderId)
	}));
	const rangeCash = closing - opening;
	return {
		...toPersonWithTab(person),
		deposits,
		range,
		rangeCash,
		rangeDeposits: sumDeposits(deposits.filter(({ isInRange }) => isInRange)),
		startingAmount: Math.max(0, Math.min(rangeCash, person.pending))
	};
}

// Desde's default: the day of the giver's last entrega given; with none, where their statement opens.
async function defaultFrom(db: D1Database, employeeId: number): Promise<string> {
	const row = await db
		.prepare('select max(handover_date) as handover_date from cash_handovers where employee_id = ?')
		.bind(employeeId)
		.first<{ handover_date: string | null }>();
	return row?.handover_date ?? (await readOpeningRange(db, employeeId)).from;
}

/**
 * A person's tab: what they hold now, cash and deposits, and their movements and handovers in the
 * range. Null when they have none, or it isn't the actor's to read.
 */
export async function getCashStatement(
	db: D1Database,
	input: unknown,
	actor: Actor | null
): Promise<CashStatement | null> {
	requireRole(actor, POLICIES.readsCashTab);
	const typed = statementInputSchema.safeParse(input);
	if (!typed.success) {
		return null;
	}
	const today = getTodaysDate();
	const { employee_id: employeeId } = typed.data;
	const range = { employeeId, from: typed.data.from ?? today, to: typed.data.to ?? today };
	if (!canReadTab(actor, employeeId) || !(await employeeHasTab(db, employeeId))) {
		return null;
	}
	return {
		...(await readStatement(db, range)),
		allows: { record: refusedFor(actor, POLICIES.receivesHandovers, null) },
		isOwn: actor.employeeId === employeeId
	};
}

/** The person's Total, Efectivo por entregar plus Depósitos de clientes: now, or as it closed on `asOf`. */
async function sumTotal(db: D1Database, employeeId: number, asOf?: string): Promise<number> {
	const [pending, deposits] = await Promise.all([
		sumPending(db, employeeId, asOf),
		listHeldDeposits(db, employeeId, asOf)
	]);
	return pending + sumDeposits(deposits);
}

// The days the person's Total can change: those with a movement on their tab or an entrega they gave
// or received, newest first, plus every day a deposit they ever held moved: its holder goes by the
// order things were recorded in, not by date, so a refund dated before the entrega that passed the
// deposit on comes off their Depósitos de clientes on a day of someone else's.
async function listActivityDates(db: D1Database, employeeId: number): Promise<string[]> {
	const { results } = await db
		.prepare(
			`select movement_date as activity_date from cash_movements where ${HOLDER_SQL} = ?1
			union
			select handover_date from cash_handovers where employee_id = ?1 or ${RECEIVER_SQL} = ?1
			union
			select movement_date from cash_movements where ${TRACKED_DEPOSIT_SQL}
				and cash_movements.entity_id in (${depositsCte('')}
					select order_id from holder_changes where holder = ?1)
			order by activity_date desc`
		)
		.bind(employeeId)
		.all<{ activity_date: string }>();
	return results.map((row) => row.activity_date);
}

function isSettled(total: number): boolean {
	return total <= 0;
}

const openingRangeInputSchema = z.object({ employee_id: z.coerce.number().int().positive() });

/**
 * The range a person's statement opens on: since they last had nothing to hand in, through today;
 * from their first movement or entrega when they always had something; this Monday-to-Sunday week
 * when they have nothing now. Null for an id that isn't one, or a tab that isn't the actor's to read.
 */
export async function getStatementOpeningRange(
	db: D1Database,
	input: unknown,
	actor: Actor | null
): Promise<DateRange | null> {
	requireRole(actor, POLICIES.readsCashTab);
	const typed = openingRangeInputSchema.safeParse(input);
	if (!typed.success || !canReadTab(actor, typed.data.employee_id)) {
		return null;
	}
	return readOpeningRange(db, typed.data.employee_id);
}

async function readOpeningRange(db: D1Database, employeeId: number): Promise<DateRange> {
	const today = getTodaysDate();
	if (isSettled(await sumTotal(db, employeeId))) {
		const weekStart = getWeekStart(today);
		return { from: weekStart, to: addDays(weekStart, 6) };
	}
	const dates = await listActivityDates(db, employeeId);
	// The Total only changes on these days, so the walk stops at the latest one closing at zero.
	for (const date of dates) {
		if (isSettled(await sumTotal(db, employeeId, date))) {
			return { from: addDays(date, 1), to: today };
		}
	}
	return { from: dates.at(-1) ?? today, to: today };
}

async function readStatement(
	db: D1Database,
	query: StatementQuery
): Promise<Omit<CashStatement, 'allows' | 'isOwn'>> {
	const openingDate = addDays(query.from, -1);
	const [pending, deposits, groups, handovers, opening, closing] = await Promise.all([
		sumPending(db, query.employeeId),
		listHeldDeposits(db, query.employeeId),
		listGroups(db, query),
		listPersonHandovers(db, query),
		sumPending(db, query.employeeId, openingDate),
		sumPending(db, query.employeeId, query.to)
	]);
	return {
		employeeId: query.employeeId,
		pending,
		deposits,
		depositsHeld: sumDeposits(deposits),
		range: { from: query.from, to: query.to },
		groups,
		handovers,
		breakdown: buildBreakdown(query.to, { openingDate, opening, closing }, handovers)
	};
}

function buildBreakdown(
	to: string,
	ends: Pick<StatementBreakdown, 'openingDate' | 'opening' | 'closing'>,
	handovers: Handover[]
): StatementBreakdown {
	const handoversSum = sumSignedHandovers(handovers);
	return {
		...ends,
		// What's left after the entregas, so the lines always add up; the counted rows add up to it.
		movements: ends.closing - ends.opening - handoversSum,
		handovers: handoversSum,
		closingDate: to < getTodaysDate() ? to : null
	};
}

// Received entregas add to the person's cash, given ones take from it.
function sumSignedHandovers(handovers: Handover[]): number {
	return handovers.reduce(
		(total, { isReceived, amount }) => total + (isReceived ? amount : -amount),
		0
	);
}

const RECEIVER_MESSAGE = 'Escoge quién recibió';

// «De», «A», «Monto», «Fecha», the ticked «Depósitos» and «Nota (opcional)», as text.
const handoverSchema = z.object({
	employee_id: z.coerce.number('Escoge quién entregó').int().positive('Escoge quién entregó'),
	receiver_employee_id: optional(z.coerce.number().int().positive()),
	amount: z.string('Escribe el valor recibido').transform(parsePesos),
	handover_date: z.iso.date('Escoge la fecha'),
	deposits: z
		.array(z.coerce.number().int().positive())
		.default([])
		.transform((ids) => [...new Set(ids)]),
	note: z
		.string()
		.trim()
		.optional()
		.transform((value) => value || null)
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
	return (
		holdsAnyRole(roles, POLICIES.managesCash) ||
		(holdsAnyRole(roles, POLICIES.receivesHandovers) && !isDriver(roles))
	);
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

/** What the giver hands over and what they hold, checked; the deposits as the entrega stores them. */
async function checkGiving(
	db: D1Database,
	form: HandoverForm
): Promise<{ refusal: Refusal } | { deposits: HeldDeposit[] }> {
	if (0 === form.amount && 0 === form.deposits.length) {
		return { refusal: messageRefusal('La entrega no lleva efectivo ni depósitos') };
	}
	const [pending, held] = await Promise.all([
		sumPending(db, form.employee_id),
		listHeldDeposits(db, form.employee_id)
	]);
	if (pending < form.amount) {
		const message = `Supera lo que tiene por entregar: ${formatBalance(pending)}`;
		return { refusal: refusal('amount', message) };
	}
	const deposits = form.deposits.map((id) => held.find(({ orderId }) => orderId === id));
	const missing = form.deposits.find((_, index) => undefined === deposits[index]);
	if (undefined !== missing) {
		const message = `El depósito del pedido #${missing} no lo tiene quien entregó`;
		return { refusal: refusal('deposits', message) };
	}
	return { deposits: deposits.filter((deposit) => undefined !== deposit) };
}

/**
 * Records an entrega de efectivo: the giver's cash, up to their Efectivo por entregar, and the
 * deposits they hold that were ticked, to the receiver: a Sales rep's tab, or the drawer. The drawer
 * names the receiver, a Sales rep receives their own. Each order whose deposit moves logs who
 * received it.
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
	const { receiverId } = receiver;
	const giving = await checkGiving(db, form.data);
	if ('refusal' in giving) {
		return giving.refusal;
	}
	const handover = { form: form.data, receiverId, deposits: giving.deposits };
	const [inserted] = await db.batch(handoverStatements(db, actor, handover));
	return { ok: true, id: inserted.meta.last_row_id };
}

type CheckedHandover = { form: HandoverForm; receiverId: number; deposits: HeldDeposit[] };

function handoverStatements(
	db: D1Database,
	actor: Actor,
	{ form, receiverId, deposits }: CheckedHandover
): D1PreparedStatement[] {
	return [
		...auditedInsert(db, {
			table: 'cash_handovers',
			entityType: 'CASH_HANDOVER',
			actor,
			values: handoverValues(form, receiverId, deposits)
		}),
		...deposits.flatMap(({ orderId }) =>
			depositReceivedStatements(db, actor, { orderId, receiverId })
		)
	];
}

function handoverValues(form: HandoverForm, receiverId: number, deposits: HeldDeposit[]) {
	const attributes = {
		receiver_employee_id: receiverId,
		deposits: deposits.map(({ orderId, amount }) => ({ order_id: orderId, amount }))
	};
	return {
		employee_id: form.employee_id,
		amount: form.amount,
		handover_date: form.handover_date,
		note: form.note,
		attributes: JSON.stringify(handoverAttributesSchema.parse(attributes))
	};
}

// The order's timeline names who received its deposit; the order row itself doesn't change.
function depositReceivedStatements(
	db: D1Database,
	actor: Actor,
	{ orderId, receiverId }: { orderId: number; receiverId: number }
): D1PreparedStatement[] {
	return auditedUpdate(db, {
		table: 'orders',
		entityType: 'ORDER',
		actor,
		id: orderId,
		current: {},
		changes: {},
		logged: { before: {}, after: { deposit_receiver_employee_id: receiverId } },
		action: 'DEPOSIT_RECEIVED'
	});
}
