import { isHttpError } from '@sveltejs/kit';
import type { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { Actor } from '../actor';
import { actorWith, ADMIN, createFixture, DRIVER, MANAGER, SALES, WAREHOUSE } from '../db/fixture';
import { getCashBook, recordMovement } from './cash';
import { listContacts } from './contacts';
import { getDispatchDay } from './dispatch';
import { listEmployees, updateEmployee } from './employees';
import { getOrderDetail, getOrderTimeline, listOrders } from './orders';
import { listProducts } from './products';
import { listQuotes } from './quotes';
import { recordPayment } from './payroll';
import { addNote, changeNote, firstNoteStatements, readNotes, type NoteSubject } from './notes';

const NOW = '2026-11-02T15:00:00Z';
const HOUR = 60 * 60 * 1000;

let fixture: ReturnType<typeof createFixture>;
let db: D1Database;
let database: DatabaseSync;

beforeEach(() => {
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime(new Date(NOW));
	fixture = createFixture();
	({ db, database } = fixture);
});

afterEach(() => {
	vi.useRealTimers();
});

type Typed = { subject: NoteSubject; id: number; text: string };

async function added(note: Typed, actor: Actor = MANAGER) {
	const result = await addNote(db, note, actor);
	if (!result.ok) {
		throw new Error(result.message);
	}
	return result.id;
}

async function thread(subject: NoteSubject, id: number, actor: Actor = MANAGER) {
	return readNotes(db, { subject, id }, actor);
}

async function refusedWith(promise: Promise<unknown>): Promise<number | undefined> {
	try {
		await promise;
	} catch (error) {
		return isHttpError(error) ? error.status : undefined;
	}
	return undefined;
}

function noteEvents() {
	return database
		.prepare("select action, before, after from events where entity_type = 'NOTE' order by id")
		.all()
		.map((row) => ({
			action: row.action,
			before: null === row.before ? null : JSON.parse(String(row.before)),
			after: JSON.parse(String(row.after))
		}));
}

// A week's settlement paid in cash, frozen from then on.
async function paidPayroll(): Promise<number> {
	const ana = await fixture.employee({ roles: ['WAREHOUSE'], start: '2026-07-01' });
	const form = {
		employee_id: String(ana.employeeId),
		period_start: '2026-10-26',
		week_number: '44',
		payment_date: '2026-10-31',
		payment_method: 'CASH',
		...Object.fromEntries(
			[
				'DAYS_WORKED',
				'SUNDAY_REST',
				'HOLIDAY_SURCHARGE',
				'HOLIDAY_NIGHT_SURCHARGE',
				'HOLIDAY_OVERTIME_DAY',
				'HOLIDAY_OVERTIME_NIGHT',
				'OVERTIME_DAY',
				'OVERTIME_NIGHT',
				'NIGHT_SURCHARGE',
				'TRANSPORT_ALLOWANCE',
				'NON_SALARY_BONUS',
				'LOANS',
				'OTHER'
			].map((concept) => [concept, '0'])
		),
		DAYS_WORKED: '6'
	};
	const result = await recordPayment(db, form, MANAGER);
	if (!result.ok) {
		throw new Error(JSON.stringify(result.errors));
	}
	const run = database
		.prepare('select id from payroll_runs where employee_id = ?')
		.get(ana.employeeId);
	return Number(run?.id);
}

async function cashMovement(): Promise<number> {
	const expense = {
		direction: 'OUT',
		description: 'Compra de jabón',
		payee: 'Almacén',
		payment_method: 'CASH',
		amount: '48.500',
		movement_date: '2026-11-02'
	};
	const result = await recordMovement(db, expense, MANAGER);
	if (!result.ok) {
		throw new Error(result.message);
	}
	return result.id;
}

// One record of each subject, written through its own service.
const RECORD_BUILDERS = new Map<NoteSubject, () => Promise<number>>([
	['CONTACT', () => fixture.contact()],
	['ORDER', () => fixture.order()],
	['QUOTE', () => fixture.quote()],
	['EMPLOYEE', async () => Number((await fixture.employee({ roles: ['WAREHOUSE'] })).employeeId)],
	['PRODUCT', () => fixture.product()],
	['PAYROLL_RUN', paidPayroll],
	['CASH_MOVEMENT', cashMovement]
]);

const SUBJECTS = [...RECORD_BUILDERS.keys()];

test.each(SUBJECTS)('a nota is added to a %s and read back in its thread', async (subject) => {
	const id = await RECORD_BUILDERS.get(subject)!();
	await added({ subject, id, text: '  Llamar antes de las 9  ' });
	expect(await thread(subject, id)).toEqual([
		expect.objectContaining({ text: 'Llamar antes de las 9', author: 'manager', editedAt: null })
	]);
});

test.each([
	['CONTACT', 'Ese contacto no existe'],
	['ORDER', 'Ese pedido no existe'],
	['QUOTE', 'Esa cotización no existe'],
	['EMPLOYEE', 'Ese empleado no existe'],
	['PRODUCT', 'Ese producto no existe'],
	['PAYROLL_RUN', 'Esa nómina no existe'],
	['CASH_MOVEMENT', 'Ese movimiento no existe']
] as const)('a nota on a missing %s is refused', async (subject, message) => {
	expect(await addNote(db, { subject, id: 999, text: 'Hola' }, ADMIN)).toMatchObject({
		ok: false,
		message
	});
});

test("each subject takes its screen's policy: warehouse and driver write on orders, not products", async () => {
	const order = await fixture.order();
	const product = await fixture.product();
	for (const actor of [WAREHOUSE, DRIVER]) {
		expect(
			await addNote(db, { subject: 'ORDER', id: order, text: 'Faltan copas' }, actor)
		).toMatchObject({ ok: true });
		const onProduct = addNote(db, { subject: 'PRODUCT', id: product, text: 'Rota' }, actor);
		expect(await refusedWith(onProduct)).toBe(403);
	}
	const forbidden = [
		['CONTACT', WAREHOUSE],
		['QUOTE', DRIVER],
		['EMPLOYEE', SALES],
		['PAYROLL_RUN', SALES],
		['CASH_MOVEMENT', WAREHOUSE]
	] as const;
	for (const [subject, actor] of forbidden) {
		expect(await refusedWith(addNote(db, { subject, id: 1, text: 'x' }, actor))).toBe(403);
	}
});

test('a blank nota is refused', async () => {
	const order = await fixture.order();
	expect(await addNote(db, { subject: 'ORDER', id: order, text: '   ' }, MANAGER)).toMatchObject({
		ok: false,
		errors: { text: 'Escribe la nota' }
	});
	expect(await thread('ORDER', order)).toEqual([]);
});

test('a cancelled order and a completed order still take notas', async () => {
	const cancelled = await fixture.order({ status: 'CANCELLED' });
	const completed = await fixture.order({ status: 'COMPLETED' });
	await added({ subject: 'ORDER', id: cancelled, text: 'Canceló por lluvia' });
	await added({ subject: 'ORDER', id: completed, text: 'Faltó una silla al cierre' });
	expect(await thread('ORDER', cancelled)).toHaveLength(1);
	expect(await thread('ORDER', completed)).toHaveLength(1);
});

test("the author is the employee's name, or the username for a login with no employee", async () => {
	const ana = await fixture.employee({ roles: ['DRIVER'], full_name: 'Ana Pérez' });
	const order = await fixture.order();
	await added({ subject: 'ORDER', id: order, text: 'Dirección errada' }, ana);
	vi.setSystemTime(new Date(Date.parse(NOW) + HOUR));
	await added({ subject: 'ORDER', id: order, text: 'Ya se corrigió' }, ADMIN);
	expect((await thread('ORDER', order)).map(({ text, author }) => ({ text, author }))).toEqual([
		{ text: 'Ya se corrigió', author: 'admin' },
		{ text: 'Dirección errada', author: 'Ana Pérez' }
	]);
});

test("the author's name is the one the employee had when writing the nota", async () => {
	const employee = {
		full_name: 'Ana Pérez',
		phone: '3106452118',
		document_id: '1036452118',
		monthly_salary: '1750905',
		position: 'Bodega'
	};
	const ana = await fixture.employee({ roles: ['DRIVER'], ...employee });
	const order = await fixture.order();
	await added({ subject: 'ORDER', id: order, text: 'Dirección errada' }, ana);
	const renamed = { ...employee, id: String(ana.employeeId), full_name: 'Ana Pérez Gómez' };
	expect(await updateEmployee(db, renamed, MANAGER)).toEqual({ ok: true, id: ana.employeeId });
	expect((await thread('ORDER', order))[0].author).toBe('Ana Pérez');
});

test("a nota stores its author's employee, or nothing for a login with no employee", async () => {
	const ana = await fixture.employee({ roles: ['DRIVER'], full_name: 'Ana Pérez' });
	const order = await fixture.order();
	await added({ subject: 'ORDER', id: order, text: 'Dirección errada' }, ana);
	await added({ subject: 'ORDER', id: order, text: 'Ya se corrigió' }, ADMIN);
	expect(
		database
			.prepare('select attributes from notes order by id')
			.all()
			.map((row) => JSON.parse(String(row.attributes)))
	).toEqual([{ employee_id: ana.employeeId, employee_name: 'Ana Pérez' }, {}]);
});

test('the thread is newest first, with each nota written', async () => {
	const order = await fixture.order();
	await added({ subject: 'ORDER', id: order, text: 'Primera' });
	vi.setSystemTime(new Date(Date.parse(NOW) + HOUR));
	await added({ subject: 'ORDER', id: order, text: 'Segunda' });
	const notes = await thread('ORDER', order);
	expect(notes.map(({ text }) => text)).toEqual(['Segunda', 'Primera']);
	expect(notes[1].createdAt).toBe(Date.parse(NOW) / 1000);
});

test('the author changes a nota within 72 hours: marked edited, logged with old and new text', async () => {
	const order = await fixture.order();
	const id = await added({ subject: 'ORDER', id: order, text: 'Faltan copas' });
	const later = Date.parse(NOW) + 71 * HOUR;
	vi.setSystemTime(new Date(later));
	expect(await changeNote(db, { noteId: id, text: 'Faltan 12 copas' }, MANAGER)).toEqual({
		ok: true
	});
	expect(await thread('ORDER', order)).toEqual([
		expect.objectContaining({ text: 'Faltan 12 copas', editedAt: later / 1000 })
	]);
	expect(noteEvents()).toEqual([
		{
			action: 'CREATED',
			before: null,
			after: { entity_type: 'ORDER', entity_id: order, body: 'Faltan copas' }
		},
		{ action: 'EDITED', before: { body: 'Faltan copas' }, after: { body: 'Faltan 12 copas' } }
	]);
});

test('a change that leaves the text the same logs nothing', async () => {
	const order = await fixture.order();
	const id = await added({ subject: 'ORDER', id: order, text: 'Faltan copas' });
	vi.setSystemTime(new Date(Date.parse(NOW) + HOUR));
	expect(await changeNote(db, { noteId: id, text: ' Faltan copas ' }, MANAGER)).toEqual({
		ok: true
	});
	expect(noteEvents().map(({ action }) => action)).toEqual(['CREATED']);
	expect((await thread('ORDER', order))[0].editedAt).toBeNull();
});

test('only the author changes a nota, and only within 72 hours', async () => {
	const ana = await fixture.employee({ roles: ['DRIVER'], full_name: 'Ana Pérez' });
	const order = await fixture.order();
	const anas = await added({ subject: 'ORDER', id: order, text: 'Dirección errada' }, ana);
	const admins = await added({ subject: 'ORDER', id: order, text: 'Revisar' }, ADMIN);
	const notAuthor = 'Solo quien escribió la nota puede cambiarla';
	// Another login with no employee, and another employee's login, aren't the author.
	expect(
		await changeNote(db, { noteId: admins, text: 'x' }, actorWith('ADMIN', 'MANAGER'))
	).toEqual({
		ok: false,
		message: notAuthor,
		errors: {}
	});
	const reassigned = { ...ana, employeeId: Number(ana.employeeId) + 100 };
	expect(await changeNote(db, { noteId: anas, text: 'x' }, reassigned)).toMatchObject({
		message: notAuthor
	});
	vi.setSystemTime(new Date(Date.parse(NOW) + 72 * HOUR + 1000));
	expect(await changeNote(db, { noteId: anas, text: 'x' }, ana)).toMatchObject({
		ok: false,
		message: 'Ya pasaron 72 horas: la nota no se puede cambiar'
	});
	expect(noteEvents().map(({ action }) => action)).toEqual(['CREATED', 'CREATED']);
});

test("a change takes the policy of the nota's subject, and refuses a missing nota", async () => {
	const product = await fixture.product();
	const id = await added({ subject: 'PRODUCT', id: product, text: 'Lote astillado' });
	const asWarehouse = changeNote(db, { noteId: id, text: 'x' }, WAREHOUSE);
	expect(await refusedWith(asWarehouse)).toBe(403);
	expect(await changeNote(db, { noteId: 999, text: 'x' }, MANAGER)).toMatchObject({
		message: 'Esa nota no existe'
	});
});

test("canChange follows changeNote's rule for the reading actor", async () => {
	const ana = await fixture.employee({ roles: ['DRIVER'], full_name: 'Ana Pérez' });
	const order = await fixture.order();
	await added({ subject: 'ORDER', id: order, text: 'Dirección errada' }, ana);
	const canChange = async (actor: Actor) => (await thread('ORDER', order, actor))[0].canChange;
	expect(await canChange(ana)).toBe(true);
	expect(await canChange(MANAGER)).toBe(false);
	vi.setSystemTime(new Date(Date.parse(NOW) + 72 * HOUR + 1000));
	expect(await canChange(ana)).toBe(false);
});

test('the service offers no way to delete a nota', async () => {
	expect(
		Object.keys(await import('./notes')).filter((name) => /delete|remove/i.test(name))
	).toEqual([]);
});

test("a nota leaves the order's Historial and «modified after staging» alone", async () => {
	const order = await fixture.order({ status: 'PICKED' });
	const before = await getOrderTimeline(db, order, MANAGER);
	await added({ subject: 'ORDER', id: order, text: 'Faltan copas' }, WAREHOUSE);
	expect(await getOrderTimeline(db, order, MANAGER)).toEqual(before);
	expect((await getOrderDetail(db, order, MANAGER))?.modifiedAfterStagingAt).toBeNull();
});

test.each([ADMIN, MANAGER, SALES, WAREHOUSE, DRIVER])(
	"getOrderDetail carries the order's thread",
	async (actor) => {
		const order = await fixture.order();
		await added({ subject: 'ORDER', id: order, text: 'Faltan copas' });
		expect((await getOrderDetail(db, order, actor))?.notes).toEqual([
			expect.objectContaining({ text: 'Faltan copas', author: 'manager' })
		]);
	}
);

test("a create form's first nota goes with the record inserted right before it", async () => {
	const order = await fixture.order();
	await db.batch(firstNoteStatements(db, { subject: 'ORDER', text: ' Cliente difícil ' }, SALES));
	expect(await thread('ORDER', order)).toEqual([
		expect.objectContaining({ text: 'Cliente difícil', author: 'sales' })
	]);
	expect(firstNoteStatements(db, { subject: 'ORDER', text: '  ' }, SALES)).toEqual([]);
});

// Each list's rows, as `id` and `hasNotes`, read by its own list reader.
const LIST_READERS = new Map<NoteSubject, () => Promise<{ id: number; hasNotes: boolean }[]>>([
	['CONTACT', async () => (await listContacts(db, {}, MANAGER)).contacts],
	['ORDER', async () => (await listOrders(db, { from: '', to: '' }, MANAGER)).orders],
	['QUOTE', async () => (await listQuotes(db, { from: '', to: '' }, MANAGER)).quotes],
	['EMPLOYEE', () => listEmployees(db, MANAGER)],
	['PRODUCT', async () => (await listProducts(db, {}, MANAGER)).products],
	['CASH_MOVEMENT', async () => (await getCashBook(db, {}, MANAGER)).entries]
]);

test.each([...LIST_READERS.keys()])(
	"a %s list's row has notes only when its record has a nota",
	async (subject) => {
		const build = RECORD_BUILDERS.get(subject)!;
		const [noted, silent] = [await build(), await build()];
		await added({ subject, id: noted, text: 'Revisar' });
		const rows = (await LIST_READERS.get(subject)!()).filter(({ id }) =>
			[noted, silent].includes(id)
		);
		expect(rows.map(({ id, hasNotes }) => ({ id, hasNotes }))).toEqual(
			expect.arrayContaining([
				{ id: noted, hasNotes: true },
				{ id: silent, hasNotes: false }
			])
		);
		expect(rows).toHaveLength(2);
	}
);

test("Despachos' rows have notes only when their order has a nota", async () => {
	const [noted, silent] = [await fixture.order(), await fixture.order()];
	await added({ subject: 'ORDER', id: noted, text: 'Faltan copas' }, DRIVER);
	const { rows } = await getDispatchDay(db, '2030-06-14', DRIVER);
	expect(rows.map(({ id, hasNotes }) => ({ id, hasNotes }))).toEqual([
		{ id: noted, hasNotes: true },
		{ id: silent, hasNotes: false }
	]);
});
