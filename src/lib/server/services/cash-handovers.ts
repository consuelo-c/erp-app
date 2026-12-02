// Entregas de efectivo, each person's Efectivo por entregar and their Depósitos en poder: the cash a
// driver or Sales rep holds for the company, and the clients' cash deposits they hold to give back.
// A handover isn't a cash movement: it moves cash from one pocket to another, so it takes no receipt
// number and never touches Caja. Every figure belongs to an employee, never to a login.

import { z } from 'zod';
import { getTodaysDate } from '$lib/datetime';
import { parsePesos } from '$lib/payroll';
import { hasCashTab, POLICIES } from '$lib/roles';
import { hasAnyRole, requireRole, type Actor } from '../actor';
import { auditedInsert } from '../audit';
import { invalid, messageRefusal, type SaveResult } from '../result';
import { optional } from '../query';
import {
	employeeHasTab,
	parseRoles,
	readMovementAttributes,
	type CashConcept,
	type PaymentMethod
} from './cash';

/**
 * From this date on, cash security deposits and their refunds leave Efectivo por entregar for
 * Depósitos en poder. Before it they keep the old rule: on the collector's tab, refunded by the drawer.
 */
export const DEPOSITS_CUTOVER = '2026-12-07';

// Whose tab a movement is on: fixed when it's recorded (cash's `holderOf`).
const HOLDER_SQL = `json_extract(cash_movements.attributes, '$.holder_employee_id')`;

// An order's deposit or deposit refund from the cutover on: tracked order by order, not on the tab.
const TRACKED_DEPOSIT_SQL = `(cash_movements.entity_type = 'ORDER'
	and cash_movements.concept in ('SECURITY_DEPOSIT', 'DEPOSIT_REFUND')
	and cash_movements.movement_date >= '${DEPOSITS_CUTOVER}')`;

const DRAWER_ROLES_SQL = POLICIES.managesCash.map((role) => `'${role}'`).join(', ');

/**
 * Each order whose cash deposit is tracked: `held`, its cash deposits less every refund, in cash,
 * by transfer or kept; `kept`, what was refunded other than in cash, now the company's cash in its
 * holder's pocket; and `holder_employee_id`, whoever recorded its latest cash deposit, null when
 * that's the drawer (a manager or admin, or a login with no employee). `orderFilter` narrows the
 * movements read, its `?` bound by the caller.
 */
function holdingsSql(orderFilter = ''): string {
	return `with deposit_movements as (
		select cash_movements.id, cash_movements.entity_id as order_id, cash_movements.concept,
			cash_movements.payment_method, cash_movements.amount, cash_movements.attributes
		from cash_movements where ${TRACKED_DEPOSIT_SQL} ${orderFilter}
	), holdings as (
		select order_id,
			sum(case when 'DEPOSIT_REFUND' = concept or 'CASH' = payment_method then amount else 0 end) as held,
			-sum(case when 'DEPOSIT_REFUND' = concept and 'CASH' <> payment_method then amount else 0 end) as kept,
			(select json_extract(latest.attributes, '$.holder_employee_id') from deposit_movements as latest
				where latest.order_id = deposit_movements.order_id and 'SECURITY_DEPOSIT' = latest.concept
				and 'CASH' = latest.payment_method and 0 < latest.amount
				order by latest.id desc limit 1) as collector
		from deposit_movements group by order_id
		having max('SECURITY_DEPOSIT' = concept and 'CASH' = payment_method and 0 < amount)
	)
	select order_id, held, kept,
		case when exists (select 1 from users, json_each(users.roles)
			where users.employee_id = holdings.collector and json_each.value in (${DRAWER_ROLES_SQL}))
		then null else collector end as holder_employee_id
	from holdings`;
}

// The range comes from the URL: missing or unreadable, an end is today.
const statementInputSchema = z.object({
	employee_id: z.coerce.number().int().positive(),
	from: optional(z.iso.date()),
	to: optional(z.iso.date())
});

export type StatementMovement = {
	id: number;
	concept: CashConcept;
	paymentMethod: PaymentMethod;
	amount: number;
	movementDate: string;
	receiptNumber: number;
	/** Only cash counts: a transfer is in the bank, a cash deposit in Depósitos en poder. */
	isCounted: boolean;
	/** A cash deposit or its refund from the cutover on: it counts in Depósitos en poder instead. */
	isDeposit: boolean;
	/** What a movement with no order or cuenta de cobro was for. */
	description: string | null;
	recordedBy: string;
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

export type Handover = {
	id: number;
	amount: number;
	handoverDate: string;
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
	range: { from: string; to: string };
	groups: StatementGroup[];
	handovers: Handover[];
};

/** Whose tab, and the dates its movements and handovers are read between. */
type StatementQuery = { employeeId: number; from: string; to: string };

/**
 * Efectivo por entregar: the cash movements on the person's tab, tracked deposits aside, plus the
 * deposits they hold that became the company's, plus the cash received in entregas, less the cash
 * they handed over.
 */
async function sumPending(db: D1Database, employeeId: number): Promise<number> {
	const row = await db
		.prepare(
			`select (select coalesce(sum(amount), 0) from cash_movements
					where ${HOLDER_SQL} = ?1 and payment_method = 'CASH' and not ${TRACKED_DEPOSIT_SQL})
				+ (select coalesce(sum(kept), 0) from (${holdingsSql()}) where holder_employee_id = ?1)
				+ (select coalesce(sum(amount), 0) from cash_handovers
					where json_extract(attributes, '$.receiver_employee_id') = ?1)
				- (select coalesce(sum(amount), 0) from cash_handovers where employee_id = ?1) as pending`
		)
		.bind(employeeId)
		.first<{ pending: number }>();
	return row!.pending;
}

/** Depósitos en poder, by order. */
async function listHeldDeposits(db: D1Database, employeeId: number): Promise<HeldDeposit[]> {
	const { results } = await db
		.prepare(
			`select holdings.order_id, holdings.held,
				json_extract(orders.client_attributes, '$.name') as client_name
			from (${holdingsSql()}) as holdings join orders on orders.id = holdings.order_id
			where holdings.holder_employee_id = ? and 0 < holdings.held
			order by holdings.order_id`
		)
		.bind(employeeId)
		.all<{ order_id: number; held: number; client_name: string }>();
	return results.map((row) => ({
		orderId: row.order_id,
		clientName: row.client_name,
		amount: row.held
	}));
}

function sumDeposits(deposits: HeldDeposit[]): number {
	return deposits.reduce((total, deposit) => total + deposit.amount, 0);
}

/** Who holds an order's cash deposit: nobody tracks one before the cutover. */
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
};

async function listGroups(
	db: D1Database,
	{ employeeId, from, to }: StatementQuery
): Promise<StatementGroup[]> {
	const { results } = await db
		.prepare(
			`select id, concept, payment_method, amount, movement_date, receipt_number, entity_type,
				entity_id, reverses_id, attributes, created_by, ${TRACKED_DEPOSIT_SQL} as is_deposit
			from cash_movements
			where ${HOLDER_SQL} = ? and movement_date between ? and ?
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
		group.movements.push({
			id: row.id,
			concept: row.concept,
			paymentMethod: row.payment_method,
			amount: row.amount,
			movementDate: row.movement_date,
			receiptNumber: row.receipt_number,
			isCounted: 'CASH' === row.payment_method && 0 === row.is_deposit,
			isDeposit: 1 === row.is_deposit,
			description: attributes.description ?? null,
			recordedBy: row.created_by
		});
		groups.set(key, group);
	}
	return [...groups.values()];
}

async function listHandovers(
	db: D1Database,
	{ employeeId, from, to }: StatementQuery
): Promise<Handover[]> {
	const { results } = await db
		.prepare(
			`select id, amount, handover_date, note, created_by from cash_handovers
			where employee_id = ? and handover_date between ? and ?
			order by handover_date desc, id desc`
		)
		.bind(employeeId, from, to)
		.all<{
			id: number;
			amount: number;
			handover_date: string;
			note: string | null;
			created_by: string;
		}>();
	return results.map((row) => ({
		id: row.id,
		amount: row.amount,
		handoverDate: row.handover_date,
		note: row.note,
		recordedBy: row.created_by
	}));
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
	const { results } = await db
		.prepare(
			`select employees.id, contacts.full_name, users.roles, users.active
			from employees join contacts on contacts.id = employees.contact_id
			left join users on users.employee_id = employees.id`
		)
		.all<EmployeeRow>();
	const people = await Promise.all(
		results.filter(hasTab).map(async (row) => ({ row, ...(await readHeld(db, row.id)) }))
	);
	return people
		.filter(
			({ row, pending, depositsHeld }) => isActiveTab(row) || isHolding(pending, depositsHeld)
		)
		.map(({ row, pending, depositsHeld }) => ({
			employeeId: row.id,
			name: row.full_name,
			pending,
			depositsHeld
		}))
		.sort((first, second) => first.name.localeCompare(second.name, 'es'));
}

async function readHeld(
	db: D1Database,
	employeeId: number
): Promise<{ pending: number; depositsHeld: number }> {
	const [pending, deposits] = await Promise.all([
		sumPending(db, employeeId),
		listHeldDeposits(db, employeeId)
	]);
	return { pending, depositsHeld: sumDeposits(deposits) };
}

function isHolding(pending: number, depositsHeld: number): boolean {
	return 0 !== pending || 0 !== depositsHeld;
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
	return readStatement(db, range);
}

async function readStatement(db: D1Database, query: StatementQuery): Promise<CashStatement> {
	const [pending, deposits, groups, handovers] = await Promise.all([
		sumPending(db, query.employeeId),
		listHeldDeposits(db, query.employeeId),
		listGroups(db, query),
		listHandovers(db, query)
	]);
	return {
		employeeId: query.employeeId,
		pending,
		deposits,
		depositsHeld: sumDeposits(deposits),
		range: { from: query.from, to: query.to },
		groups,
		handovers
	};
}

// SQLite validates nothing: an entrega's JSON is checked on write.
const handoverAttributesSchema = z.object({
	/** Who received it: absent, a login with no employee received it into the drawer. */
	receiver_employee_id: z.number().int().positive().optional()
});

const AMOUNT_MESSAGE = 'Escribe un valor mayor que cero';

// «Entregó», «Recibido», «Fecha» and «Nota (opcional)», every field as text.
const handoverSchema = z.object({
	employee_id: z.coerce.number('Escoge quién entregó').int().positive('Escoge quién entregó'),
	amount: z
		.string(AMOUNT_MESSAGE)
		.transform(parsePesos)
		.pipe(z.number().int().positive(AMOUNT_MESSAGE)),
	handover_date: z.iso.date('Escoge la fecha'),
	note: z
		.string()
		.trim()
		.optional()
		.transform((value) => value || null)
});

/**
 * Records the cash a person handed in: their tab goes down by it. Only the drawer records one, and
 * whatever it falls short of stays on the tab: nothing else moves.
 */
export async function recordHandover(
	db: D1Database,
	input: unknown,
	actor: Actor | null
): Promise<SaveResult<{ id: number }>> {
	requireRole(actor, POLICIES.managesCash);
	const form = handoverSchema.safeParse(input);
	if (!form.success) {
		return invalid(form.error);
	}
	if (!(await employeeHasTab(db, form.data.employee_id))) {
		return messageRefusal('Esa persona no tiene efectivo por entregar', 'employee_id');
	}
	const [inserted] = await db.batch(
		auditedInsert(db, {
			table: 'cash_handovers',
			entityType: 'CASH_HANDOVER',
			actor,
			values: handoverValues(form.data, actor)
		})
	);
	return { ok: true, id: inserted.meta.last_row_id };
}

function handoverValues(form: z.output<typeof handoverSchema>, actor: Actor) {
	// STUB: #786 lets the manager or admin name another receiver, and Sales reps receive their own.
	const attributes = { receiver_employee_id: actor.employeeId ?? undefined };
	return {
		employee_id: form.employee_id,
		amount: form.amount,
		handover_date: form.handover_date,
		note: form.note,
		attributes: JSON.stringify(handoverAttributesSchema.parse(attributes))
	};
}
