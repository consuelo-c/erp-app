import { expect, test } from 'vitest';
import { createMemoryD1 } from './db/memory-d1';
import { getDb, getEnv } from './platform';
import { useTestEnvironment } from './test-workers';

test("getEnv hands over the Worker's environment, getDb its database", () => {
	const { db } = createMemoryD1();
	useTestEnvironment({ DB: db, PASSWORD_PEPPER: 'pepper' });
	expect(getEnv().PASSWORD_PEPPER).toBe('pepper');
	expect(getDb()).toBe(db);
});

test('reads the environment at call time, so a swapped one is seen', () => {
	const first = createMemoryD1().db;
	const second = createMemoryD1().db;
	useTestEnvironment({ DB: first });
	expect(getDb()).toBe(first);
	useTestEnvironment({ DB: second });
	expect(getDb()).toBe(second);
});
