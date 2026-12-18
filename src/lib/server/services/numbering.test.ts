import { isHttpError } from '@sveltejs/kit';
import { beforeEach, expect, test } from 'vitest';
import { getTodaysDate } from '#lib/datetime.ts';
import { ADMIN, createFixture, DRIVER, MANAGER, SALES, WAREHOUSE } from '../db/fixture';
import { getMovement, recordMovement } from './cash';
import { getNumbering, updateNumbering, type NumberSeries } from './numbering';
import { getAuditLog } from './reports';

let fixture: ReturnType<typeof createFixture>;
let db: D1Database;

beforeEach(() => {
	fixture = createFixture();
	({ db } = fixture);
});

async function issueReceipt(direction: 'IN' | 'OUT'): Promise<number> {
	const saved = await recordMovement(
		db,
		{
			direction,
			description: 'Compra de jabón',
			payee: 'Luz Marina Restrepo',
			amount: '45000',
			payment_method: 'CASH',
			movement_date: getTodaysDate()
		},
		MANAGER
	);
	if (!saved.ok) {
		throw new Error(saved.message);
	}
	return (await getMovement(db, saved.id, MANAGER))!.receiptNumber;
}

async function issueReceivable(): Promise<number> {
	return fixture.receivable([await fixture.order()]);
}

function issue(series: NumberSeries): Promise<number> {
	switch (series) {
		case 'ORDERS':
			return fixture.order();
		case 'QUOTES':
			return fixture.quote();
		case 'RECEIVABLES':
			return issueReceivable();
		case 'INFLOW_RECEIPTS':
			return issueReceipt('IN');
		case 'OUTFLOW_RECEIPTS':
			return issueReceipt('OUT');
	}
}

const ALL_SERIES: NumberSeries[] = [
	'ORDERS',
	'QUOTES',
	'RECEIVABLES',
	'INFLOW_RECEIPTS',
	'OUTFLOW_RECEIPTS'
];

async function numberingOf(series: NumberSeries) {
	return (await getNumbering(db, ADMIN))[series];
}

async function readChanges() {
	const { events } = await getAuditLog(db, { entityType: 'SETTINGS' }, ADMIN);
	return events.flatMap(({ changes, username }) =>
		changes.map((change) => ({ ...change, username }))
	);
}

test('with nothing ever set, every series starts at 1 and follows its last number', async () => {
	for (const series of ALL_SERIES) {
		expect(await numberingOf(series)).toEqual({ last: 0, next: 1 });
	}
	expect(await issueReceipt('IN')).toBe(1);
	expect(await issueReceipt('IN')).toBe(2);
	expect(await issueReceipt('OUT')).toBe(1);
	expect(await fixture.quote()).toBe(1);
	expect(await numberingOf('INFLOW_RECEIPTS')).toEqual({ last: 2, next: 3 });
	expect(await numberingOf('OUTFLOW_RECEIPTS')).toEqual({ last: 1, next: 2 });
	expect(await numberingOf('QUOTES')).toEqual({ last: 1, next: 2 });
});

test.each(ALL_SERIES)('%s: takes the number set on an empty table', async (series) => {
	expect(await updateNumbering(db, { [series]: '4885' }, ADMIN)).toEqual({ ok: true });
	expect(await numberingOf(series)).toEqual({ last: 0, next: 4885 });
	expect(await issue(series)).toBe(4885);
	expect(await issue(series)).toBe(4886);
	expect(await numberingOf(series)).toEqual({ last: 4886, next: 4887 });
});

test.each(ALL_SERIES)('%s: takes the number set after others', async (series) => {
	await issue(series);
	expect(await updateNumbering(db, { [series]: ' 50 ' }, ADMIN)).toEqual({ ok: true });
	expect(await issue(series)).toBe(50);
	expect(await issue(series)).toBe(51);
});

test.each(ALL_SERIES)('%s: setting it leaves the other series alone', async (series) => {
	await updateNumbering(db, { [series]: '50' }, ADMIN);
	for (const other of ALL_SERIES.filter((each) => series !== each)) {
		expect(await numberingOf(other)).toEqual({ last: 0, next: 1 });
	}
});

test.each(ALL_SERIES)(
	'%s: refuses a number already used, a blank and what is not a whole number',
	async (series) => {
		await updateNumbering(db, { [series]: '50' }, ADMIN);
		await issue(series);
		for (const typed of ['50', '49', '0', '-60', '', '  ', 'abc', '60.5', '1e3', '1.000']) {
			const result = await updateNumbering(db, { [series]: typed }, ADMIN);
			expect(result, typed).toMatchObject({
				ok: false,
				errors: { [series]: 'Escribe un número entero mayor que 50, el último usado' }
			});
		}
		expect(await numberingOf(series)).toEqual({ last: 50, next: 51 });
	}
);

test('a series without documents refuses zero, with no last number to name', async () => {
	expect(await updateNumbering(db, { ORDERS: '0' }, ADMIN)).toMatchObject({
		errors: { ORDERS: 'Escribe un número entero mayor que cero' }
	});
});

test('one wrong number saves none of them', async () => {
	const result = await updateNumbering(db, { ORDERS: '50', QUOTES: '' }, ADMIN);
	expect(result).toMatchObject({ ok: false, errors: { QUOTES: expect.any(String) } });
	expect(await numberingOf('ORDERS')).toEqual({ last: 0, next: 1 });
});

test.each(ALL_SERIES)('%s: a jump no document took is lowered', async (series) => {
	await issue(series);
	await updateNumbering(db, { [series]: '48850' }, ADMIN);
	expect(await updateNumbering(db, { [series]: '4885' }, ADMIN)).toEqual({ ok: true });
	expect(await issue(series)).toBe(4885);
});

test.each(ALL_SERIES)(
	'%s: a document issued while saving never has its number repeated',
	async (series) => {
		await issue(series);
		const before = await numberingOf(series);
		const { batch } = db;
		db.batch = async (statements) => {
			db.batch = batch;
			await issue(series);
			await issue(series);
			return db.batch(statements);
		};
		await updateNumbering(db, { [series]: String(before.next + 1) }, ADMIN);
		const { last, next } = await numberingOf(series);
		expect(last).toBeGreaterThan(before.last);
		expect(next).toBe(last + 1);
		expect(await issue(series)).toBe(next);
	}
);

test('each changed series, and only those, shows in Auditoría with its old and new number', async () => {
	await issueReceipt('IN');
	await updateNumbering(
		db,
		{
			ORDERS: '50',
			QUOTES: '1',
			RECEIVABLES: '4885',
			INFLOW_RECEIPTS: '300',
			OUTFLOW_RECEIPTS: '1'
		},
		ADMIN
	);
	const changes = await readChanges();
	expect(changes).toHaveLength(3);
	expect(changes).toEqual(
		expect.arrayContaining([
			{ column: 'orders_next_number', before: 1, after: 50, username: 'admin' },
			{ column: 'receivables_next_number', before: 1, after: 4885, username: 'admin' },
			{ column: 'inflow_receipts_next_number', before: 2, after: 300, username: 'admin' }
		])
	);
});

test('only ADMIN reads or sets the numbering', async () => {
	for (const actor of [MANAGER, SALES, WAREHOUSE, DRIVER]) {
		const refusals = [
			getNumbering(db, actor).catch((caught) => caught),
			updateNumbering(db, { ORDERS: '50' }, actor).catch((caught) => caught)
		];
		for (const refusal of await Promise.all(refusals)) {
			expect(isHttpError(refusal, 403)).toBe(true);
		}
	}
});
