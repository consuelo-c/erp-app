import { z } from 'zod';
import { POLICIES, ROLES, type Role } from '#lib/roles.ts';
import { requireRole, rolesSchema, type Actor } from '../actor';
import { auditedInsert, auditedUpdate, type Row } from '../audit';
import { hashPassword } from '../password';
import { invalid, messageRefusal, type SaveResult } from '../result';
import { findDeactivateProblem, NOT_FOUND } from '../login-rules';
import { findLogin, listEmployees } from './employees';
import { optional, pageOfList, searchTextSchema, sortFields } from '../query';
import { matchesEveryWord } from '#lib/format.ts';
import { ROLE_LABELS } from '#lib/labels.ts';
import { matchesStatus } from '#lib/status-filter.ts';

type Environment = { db: D1Database; pepper: string };

const NO_LOGIN = 'Este empleado no tiene login';

export type Login = {
	id: number;
	username: string;
	roles: Role[];
	employee: { id: number; fullName: string } | null;
	isActive: boolean;
};

export type LoginRow = {
	id: number;
	username: string;
	roles: string;
	active: number;
	employee_id: number | null;
	full_name: string | null;
};

const employeeIdSchema = z.preprocess(
	(value) => ('' === value ? null : value),
	z.coerce.number().int().positive().nullable()
);

const idSchema = z.coerce.number().int().positive();

const passwordSchema = z.string().min(8, 'La contraseña debe tener al menos 8 caracteres');

const formRolesSchema = z
	.array(z.string())
	.min(1, 'Escoge al menos un rol')
	.pipe(rolesSchema)
	.transform((roles) => ROLES.filter((role) => roles.includes(role)));

const createSchema = z.object({
	username: z
		.string()
		.trim()
		.toLowerCase()
		.min(1, 'Escribe el usuario')
		.refine((username) => 'system' !== username, 'Ese usuario está reservado'),
	roles: formRolesSchema,
	employee_id: employeeIdSchema,
	password: passwordSchema
});

const rolesUpdateSchema = z.object({ id: idSchema, roles: formRolesSchema });
const passwordUpdateSchema = z.object({ id: idSchema, password: passwordSchema });
const reassignSchema = z.object({
	id: idSchema,
	employee_id: employeeIdSchema,
	password: passwordSchema
});
const loginIdSchema = z.object({ id: idSchema });

export const SELECT_LOGIN = `select users.id, users.username, users.roles, users.active, users.employee_id, contacts.full_name
	from users left join employees on employees.id = users.employee_id
	left join contacts on contacts.id = employees.contact_id`;

export function toLogin(row: LoginRow): Login {
	return {
		id: row.id,
		username: row.username,
		roles: rolesSchema.parse(JSON.parse(row.roles)),
		employee:
			null === row.employee_id ? null : { id: row.employee_id, fullName: row.full_name ?? '' },
		isActive: 1 === row.active
	};
}

export async function listLogins(db: D1Database, actor: Actor | null): Promise<Login[]> {
	requireRole(actor, POLICIES.logins);
	const { results } = await db
		.prepare(`${SELECT_LOGIN} order by users.active desc, users.username`)
		.all<LoginRow>();
	return results.map(toLogin);
}

export const LOGIN_STATUSES = ['activos', 'inactivos', 'todos'] as const;

const loginListSchema = z.object({
	text: optional(searchTextSchema),
	status: z.enum(LOGIN_STATUSES).catch('activos'),
	...sortFields(['username', 'employee', 'roles', 'status']),
	page: z.coerce.number().int().min(1).catch(1)
});

export type LoginFilters = z.output<typeof loginListSchema>;

export type LoginsPage = {
	logins: Login[];
	hasRecords: boolean;
	total: number;
	pageCount: number;
	filters: LoginFilters;
};

function loginOrder(filters: LoginFilters): (first: Login, second: Login) => number {
	const sign = 'desc' === filters.direction ? -1 : 1;
	const byUsername = (first: Login, second: Login) =>
		first.username.localeCompare(second.username, 'es');
	const roles = (login: Login) => login.roles.map((role) => ROLE_LABELS[role]).join(' ');
	const by = {
		username: byUsername,
		employee: (first: Login, second: Login) =>
			(first.employee?.fullName ?? '').localeCompare(second.employee?.fullName ?? '', 'es'),
		roles: (first: Login, second: Login) => roles(first).localeCompare(roles(second), 'es'),
		status: (first: Login, second: Login) => Number(second.isActive) - Number(first.isActive)
	}[filters.sort ?? 'username'];
	return (first, second) => sign * by(first, second) || byUsername(first, second);
}

export async function listLoginsPage(
	db: D1Database,
	input: unknown,
	actor: Actor | null
): Promise<LoginsPage> {
	const filters = loginListSchema.parse(input ?? {});
	const { text } = filters;
	const everyone = await listLogins(db, actor);
	const matching = everyone
		.filter(({ isActive }) => matchesStatus(isActive, filters.status))
		.filter(
			({ username, employee }) =>
				undefined === text ||
				matchesEveryWord(username, text) ||
				(null !== employee && matchesEveryWord(employee.fullName, text))
		)
		.toSorted(loginOrder(filters));
	const { items, total, page, pageCount } = pageOfList(matching, filters.page);
	return {
		logins: items,
		hasRecords: 0 < everyone.length,
		total,
		pageCount,
		filters: { ...filters, page }
	};
}

export async function listEmployeesWithoutLogin(
	db: D1Database,
	actor: Actor | null
): Promise<{ id: number; fullName: string }[]> {
	requireRole(actor, POLICIES.logins);
	const [employees, { results }] = await Promise.all([
		listEmployees(db, actor),
		db
			.prepare('select employee_id from users where employee_id is not null')
			.all<{ employee_id: number }>()
	]);
	const withLogin = new Set(results.map((row) => row.employee_id));
	return employees
		.filter((employee) => employee.isEmployed && !withLogin.has(employee.id))
		.map(({ id, fullName }) => ({ id, fullName }));
}

async function findConflict(
	db: D1Database,
	{ username, employeeId }: { username: string; employeeId: number | null },
	actor: Actor
): Promise<string | null> {
	if (
		null !== (await db.prepare('select 1 from users where username = ?').bind(username).first())
	) {
		return 'Ya existe un login con ese usuario';
	}
	return findEmployeeProblem(db, employeeId, actor);
}

async function findEmployeeProblem(
	db: D1Database,
	employeeId: number | null,
	actor: Actor
): Promise<string | null> {
	const assignable = await listEmployeesWithoutLogin(db, actor);
	if (null !== employeeId && !assignable.some((employee) => employee.id === employeeId)) {
		return 'Ese empleado ya tiene login o no está trabajando';
	}
	return null;
}

async function passwordColumns(password: string, pepper: string): Promise<Row> {
	const stored = await hashPassword(password, pepper);
	return {
		password_hash: stored.hash,
		password_salt: stored.salt,
		password_iterations: stored.iterations
	};
}

export async function createLogin(
	{ db, pepper }: Environment,
	input: unknown,
	actor: Actor | null
): Promise<SaveResult<{ id: number }>> {
	requireRole(actor, POLICIES.logins);
	const parsed = createSchema.safeParse(input);
	if (!parsed.success) {
		return invalid(parsed.error);
	}
	const { username, roles, employee_id, password } = parsed.data;
	const conflict = await findConflict(db, { username, employeeId: employee_id }, actor);
	if (null !== conflict) {
		return messageRefusal(conflict);
	}
	const [insert, event] = auditedInsert(db, {
		table: 'users',
		entityType: 'USER',
		actor,
		values: { username, roles: JSON.stringify(roles), employee_id },
		unlogged: await passwordColumns(password, pepper)
	});
	const [inserted] = await db.batch<{ id: number }>([insert, event]);
	return { ok: true, id: inserted.meta.last_row_id };
}

export async function getLogin(
	db: D1Database,
	id: number,
	actor: Actor | null
): Promise<Login | null> {
	requireRole(actor, POLICIES.logins);
	const row = await db.prepare(`${SELECT_LOGIN} where users.id = ?`).bind(id).first<LoginRow>();
	return null === row ? null : toLogin(row);
}

function findRolesProblem(login: Login | null, roles: Role[], actor: Actor): string | null {
	if (null === login) {
		return NOT_FOUND;
	}
	if (login.username === actor.username && !roles.includes('ADMIN')) {
		return 'No puedes quitarte el rol de Administrador';
	}
	return null;
}

export async function updateRoles(
	db: D1Database,
	input: unknown,
	actor: Actor | null
): Promise<SaveResult<{ id: number }>> {
	requireRole(actor, POLICIES.logins);
	const parsed = rolesUpdateSchema.safeParse(input);
	if (!parsed.success) {
		return invalid(parsed.error);
	}
	const { id, roles } = parsed.data;
	const login = await getLogin(db, id, actor);
	const problem = findRolesProblem(login, roles, actor);
	if (null !== problem) {
		return messageRefusal(problem);
	}
	const statements = auditedUpdate(db, {
		table: 'users',
		entityType: 'USER',
		actor,
		id,
		current: { roles: JSON.stringify(login!.roles) },
		changes: { roles: JSON.stringify(roles) }
	});
	if (0 < statements.length) {
		await db.batch(statements);
	}
	return { ok: true, id };
}

type SessionEndingWrite = {
	login: Login;
	current: Row;
	changes: Row;
	unlogged?: Row;
	action?: string;
};

async function applySessionEndingWrite(
	db: D1Database,
	actor: Actor,
	{ login, ...write }: SessionEndingWrite
): Promise<SaveResult<{ id: number }>> {
	const update = auditedUpdate(db, {
		table: 'users',
		entityType: 'USER',
		actor,
		id: login.id,
		...write
	});
	const endSessions = db.prepare('delete from sessions where user_id = ?').bind(login.id);
	await db.batch([...update, endSessions]);
	return { ok: true, id: login.id };
}

export async function setPassword(
	{ db, pepper }: Environment,
	input: unknown,
	actor: Actor | null
): Promise<SaveResult<{ id: number }>> {
	requireRole(actor, POLICIES.logins);
	const parsed = passwordUpdateSchema.safeParse(input);
	if (!parsed.success) {
		return invalid(parsed.error);
	}
	const login = await getLogin(db, parsed.data.id, actor);
	if (null === login) {
		return messageRefusal(NOT_FOUND);
	}
	return applySessionEndingWrite(db, actor, {
		login,
		action: 'PASSWORD_SET',
		current: {},
		changes: {},
		unlogged: await passwordColumns(parsed.data.password, pepper)
	});
}

async function findReassignProblem(
	db: D1Database,
	{ login, employeeId }: { login: Login | null; employeeId: number | null },
	actor: Actor
): Promise<string | null> {
	if (null === login) {
		return NOT_FOUND;
	}
	if ((login.employee?.id ?? null) === employeeId) {
		return 'Escoge un empleado distinto al actual';
	}
	return findEmployeeProblem(db, employeeId, actor);
}

export async function reassignLogin(
	{ db, pepper }: Environment,
	input: unknown,
	actor: Actor | null
): Promise<SaveResult<{ id: number }>> {
	requireRole(actor, POLICIES.logins);
	const parsed = reassignSchema.safeParse(input);
	if (!parsed.success) {
		return invalid(parsed.error);
	}
	const { id, employee_id, password } = parsed.data;
	const login = await getLogin(db, id, actor);
	const problem = await findReassignProblem(db, { login, employeeId: employee_id }, actor);
	if (null !== problem) {
		return messageRefusal(problem);
	}
	return applySessionEndingWrite(db, actor, {
		login: login!,
		current: { employee_id: login!.employee?.id ?? null },
		changes: { employee_id },
		unlogged: await passwordColumns(password, pepper)
	});
}

export async function deactivateLogin(
	db: D1Database,
	input: unknown,
	actor: Actor | null
): Promise<SaveResult<{ id: number }>> {
	requireRole(actor, POLICIES.logins);
	const parsed = loginIdSchema.safeParse(input);
	if (!parsed.success) {
		return invalid(parsed.error);
	}
	const login = await getLogin(db, parsed.data.id, actor);
	const problem = findDeactivateProblem(login, actor);
	if (null !== problem) {
		return messageRefusal(problem);
	}
	return applySessionEndingWrite(db, actor, {
		login: login!,
		current: { active: 1 },
		changes: { active: 0 }
	});
}

export async function deactivateEmployeeLogin(
	db: D1Database,
	employeeId: number,
	actor: Actor | null
): Promise<SaveResult<{ id: number }>> {
	requireRole(actor, POLICIES.logins);
	const login = await findLogin(db, employeeId);
	if (null === login) {
		return messageRefusal(NO_LOGIN);
	}
	return deactivateLogin(db, { id: login.id }, actor);
}

export async function reactivateLogin(
	db: D1Database,
	input: unknown,
	actor: Actor | null
): Promise<SaveResult<{ id: number }>> {
	requireRole(actor, POLICIES.logins);
	const parsed = loginIdSchema.safeParse(input);
	if (!parsed.success) {
		return invalid(parsed.error);
	}
	const login = await getLogin(db, parsed.data.id, actor);
	if (null === login) {
		return messageRefusal(NOT_FOUND);
	}
	if (login.isActive) {
		return messageRefusal('Este login ya está activo');
	}
	const write = { table: 'users', entityType: 'USER', actor, id: login.id };
	await db.batch(auditedUpdate(db, { ...write, current: { active: 0 }, changes: { active: 1 } }));
	return { ok: true, id: login.id };
}
