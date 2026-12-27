import { withoutComments } from '#lib/test-html.ts';
import { render } from 'svelte/server';
import { beforeEach, expect, test } from 'vitest';
import { ADMIN, createFixture, TEST_PASSWORD, TEST_PEPPER } from '#lib/server/db/fixture.ts';
import { useTestEnvironment } from '#lib/server/test-workers.ts';
import { createLogin } from '#lib/server/services/logins.ts';
import { load } from './+layout.server';
import Page from './+page.svelte';

let fixture: ReturnType<typeof createFixture>;

beforeEach(() => {
	fixture = createFixture();
	useTestEnvironment({ DB: fixture.db });
});

async function screenOf(id: number): Promise<string> {
	const data = await load({ locals: { user: ADMIN }, params: { id: String(id) } } as never);
	return withoutComments(render(Page, { props: { data, form: null } as never }).body);
}

test('the «Empleado» name links to the employee page', async () => {
	const { employeeId, username } = await fixture.employee({
		roles: ['WAREHOUSE'],
		full_name: 'Carlos Vélez'
	});
	const row = await fixture.db
		.prepare('select id from users where username = ?')
		.bind(username)
		.first<{ id: number }>();
	const html = await screenOf(Number(row?.id));
	expect(html).toMatch(
		new RegExp(`<a[^>]*href="/personal/${employeeId}"[^>]*>\\s*Carlos Vélez\\s*</a>`)
	);
});

test('a login without an employee shows «Sin empleado» as plain text', async () => {
	const created = await createLogin(
		{ db: fixture.db, pepper: TEST_PEPPER },
		{ username: 'sinempleado', roles: ['WAREHOUSE'], employee_id: '', password: TEST_PASSWORD },
		ADMIN
	);
	if (!created.ok) {
		throw new Error(created.message);
	}
	const html = await screenOf(created.id);
	expect(html).toContain('Sin empleado');
	expect(html).not.toMatch(/<a[^>]*>\s*Sin empleado/);
});
