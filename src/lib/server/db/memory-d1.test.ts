import { expect, test } from 'vitest';
import { MANAGER } from './fixture';
import { createMemoryD1 } from './memory-d1';
import { movementStatements, type Movement } from '../services/cash';

const expense: Movement = {
	concept: 'OTHER_EXPENSE',
	payment_method: 'CASH',
	amount: -45000,
	movement_date: '2026-10-17',
	entity_type: null,
	entity_id: null,
	attributes: { description: 'Compra de jabón' }
};

test("a batch is atomic, as D1's is: a failing statement undoes the ones before it", async () => {
	const { db, database } = createMemoryD1();
	await expect(
		db.batch([...movementStatements(db, MANAGER, expense), db.prepare('select * from missing')])
	).rejects.toThrow(/missing/);
	expect(database.prepare('select count(*) as rows from cash_movements').get()?.rows).toBe(0);
	expect(database.prepare('select count(*) as rows from events').get()?.rows).toBe(0);
});

test("each batch result carries its insert's meta.last_row_id, as D1's does", async () => {
	const { db } = createMemoryD1();
	await db.batch(movementStatements(db, MANAGER, expense));
	const [first] = await db.batch(movementStatements(db, MANAGER, expense));
	expect(first.meta.last_row_id).toBe(2);
});
