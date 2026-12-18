import { SETTINGS } from '#lib/settings.ts';
import { beforeEach, expect, test } from 'vitest';
import { ADMIN, createFixture, MANAGER, TEST_PEPPER } from '../db/fixture';
import type { SaveResult } from '../result';
import { createContact, createLabel, renameLabel, updateContact } from './contacts';
import { createEmployee, endEmployment, rehire, updateEmployee } from './employees';
import { reverseCount, submitCount } from './inventory';
import { createLogin, reassignLogin, setPassword, updateRoles } from './logins';
import { createProduct, updateProduct } from './products';
import {
	overrideFrozenHoliday,
	updateBreB,
	updateHelp,
	updateHolidays,
	updateSystemSettings,
	updateTerms
} from './settings';

const blank = (...names: string[]) => Object.fromEntries(names.map((name) => [name, '']));

const ENGLISH_DEFAULT = /^(Invalid|Too small|Too big|Required|Expected)|expected (string|number)/i;

let db: D1Database;

beforeEach(() => {
	({ db } = createFixture());
});

function messagesOf(result: SaveResult): string[] {
	if (result.ok) {
		return [];
	}
	return [result.message, ...Object.values(result.errors)];
}

async function expectSpanish(refusal: Promise<SaveResult>) {
	const messages = messagesOf(await refusal);
	expect(messages.length).toBeGreaterThan(0);
	for (const message of messages) {
		expect(message).not.toMatch(ENGLISH_DEFAULT);
	}
}

test('the logins forms refuse an empty post in Spanish', async () => {
	const env = { db, pepper: TEST_PEPPER };
	await expectSpanish(
		createLogin(env, { roles: [], ...blank('username', 'password', 'employee_id') }, ADMIN)
	);
	await expectSpanish(updateRoles(db, { id: '1', roles: [] }, ADMIN));
	await expectSpanish(setPassword(env, { id: '1', ...blank('password') }, ADMIN));
	await expectSpanish(reassignLogin(env, { id: '1', ...blank('employee_id', 'password') }, ADMIN));
});

test('the personal forms refuse an empty post in Spanish', async () => {
	await expectSpanish(
		createEmployee(
			db,
			blank('full_name', 'document_id', 'phone', 'whatsapp', 'monthly_salary', 'position', 'start'),
			ADMIN
		)
	);
	await expectSpanish(
		updateEmployee(
			db,
			{ id: '1', ...blank('full_name', 'document_id', 'monthly_salary', 'position') },
			ADMIN
		)
	);
	await expectSpanish(endEmployment(db, { id: '1', ...blank('end') }, ADMIN));
	await expectSpanish(rehire(db, { id: '1', ...blank('start') }, ADMIN));
});

test('the inventario forms refuse an empty post in Spanish', async () => {
	await expectSpanish(submitCount(db, { items: [] }, ADMIN));
	await expectSpanish(
		submitCount(db, { items: [{ product_id: 1, counted_qty: undefined }] }, ADMIN)
	);
	await expectSpanish(reverseCount(db, { id: '1', ...blank('reason') }, MANAGER));
	await expectSpanish(reverseCount(db, { id: '1' }, MANAGER));
});

test('the productos and contactos forms refuse an empty post in Spanish', async () => {
	await expectSpanish(
		createProduct(db, blank('name', 'category', 'rental_price', 'total_quantity'), ADMIN)
	);
	await expectSpanish(
		updateProduct(db, { id: '1', ...blank('name', 'category', 'rental_price') }, ADMIN)
	);
	await expectSpanish(createContact(db, blank('full_name', 'document_id', 'phone'), ADMIN));
	await expectSpanish(
		updateContact(db, { id: '1', ...blank('full_name', 'document_id', 'phone') }, ADMIN)
	);
});

test('the configuración forms refuse an empty post in Spanish', async () => {
	await expectSpanish(createLabel(db, blank('name'), ADMIN));
	await expectSpanish(renameLabel(db, { key: 'x', ...blank('name') }, ADMIN));
	await expectSpanish(updateHolidays(db, { holidays: '[{"date":"","label":""}]' }, ADMIN));
	await expectSpanish(
		overrideFrozenHoliday(
			db,
			{ original: '2026-05-18', ...blank('date', 'label', 'reason') },
			ADMIN
		)
	);
	await expectSpanish(updateBreB(db, { qr: 'x', key: 'y' }, ADMIN));
	await expectSpanish(updateHelp(db, blank('text'), ADMIN));
	await expectSpanish(updateTerms(db, { text: 'x'.repeat(100_000) }, ADMIN));
	await expectSpanish(
		updateSystemSettings(
			db,
			{
				modules: ['COMPANY', 'PAYROLL', 'QUOTES'],
				values: Object.fromEntries(
					Object.keys(SETTINGS).flatMap((key) => [
						[key, ''],
						[`${key}.hour`, ''],
						[`${key}.minute`, ''],
						[`${key}.period`, '']
					])
				)
			},
			ADMIN
		)
	);
});
