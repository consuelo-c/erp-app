import { isHttpError } from '@sveltejs/kit';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { Actor } from '#lib/server/actor.ts';
import { createFixture, MANAGER } from '#lib/server/db/fixture.ts';
import { useTestEnvironment } from '#lib/server/test-workers.ts';
import type { loadOwnHours } from './own.ts';
import type { loadEmployeeHours } from './empleado/employee.ts';
import type { loadTeamHours } from './equipo/team.ts';
import * as ownBare from './+page.server';
import * as ownPath from './[semana]/[dia]/+page.server';
import * as employeeBare from './empleado/+page.server';
import * as employeePath from './empleado/[empleado]/[semana]/[dia]/+page.server';
import * as teamBare from './equipo/+page.server';
import * as teamPath from './equipo/[semana]/+page.server';

const TODAY = '2026-07-31';
const THURSDAY = '2026-07-23';

type Loaded<Load extends (...arguments_: never[]) => unknown> = Awaited<ReturnType<Load>>;

let ana: Actor;
let employeeId: string;

const cookies = { get: () => undefined, set: () => {}, delete: () => {} };

beforeEach(async () => {
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime(new Date(`${TODAY}T17:00:00Z`));
	const fixture = createFixture();
	useTestEnvironment({ DB: fixture.db });
	ana = await fixture.employee({
		roles: ['WAREHOUSE'],
		full_name: 'Ana Pérez',
		start: '2026-07-01'
	});
	employeeId = String(ana.employeeId);
});

afterEach(() => {
	vi.useRealTimers();
});

function eventFor(user: Actor, params: Record<string, string> = {}) {
	return { cookies, locals: { user }, params, url: new URL('http://localhost/horas') };
}

async function failure(attempt: Promise<unknown>) {
	return attempt.catch((thrown: unknown) => thrown);
}

test('/horas without parameters opens today in its week', async () => {
	const data = (await ownBare.load(eventFor(ana) as never)) as Loaded<typeof loadOwnHours>;
	expect(data.hours).toMatchObject({ day: { workDate: TODAY } });
	expect(data.hours?.week[0].workDate).toBe('2026-07-27');
});

test('/horas/[semana]/[dia] opens the given week and day independently', async () => {
	const data = (await ownPath.load(
		eventFor(ana, { semana: '2026-07-20', dia: THURSDAY }) as never
	)) as Loaded<typeof loadOwnHours>;
	expect(data.hours).toMatchObject({ day: { workDate: THURSDAY } });
	expect(data.hours?.week[0].workDate).toBe('2026-07-20');
	const another = (await ownPath.load(
		eventFor(ana, { semana: '2026-07-06', dia: TODAY }) as never
	)) as Loaded<typeof loadOwnHours>;
	expect(another.hours).toMatchObject({ day: { workDate: TODAY } });
	expect(another.hours?.week[0].workDate).toBe('2026-07-06');
});

test('an invalid day in the path is a missing day and an invalid week falls back to the day`s week', async () => {
	const missing = await failure(
		Promise.resolve(ownPath.load(eventFor(ana, { semana: '2026-07-20', dia: 'basura' }) as never))
	);
	expect(isHttpError(missing, 404)).toBe(true);
	const data = (await ownPath.load(
		eventFor(ana, { semana: 'basura', dia: THURSDAY }) as never
	)) as Loaded<typeof loadOwnHours>;
	expect(data.hours?.week[0].workDate).toBe('2026-07-20');
});

test('/horas/empleado without parameters opens the first employee today', async () => {
	const data = (await employeeBare.load(eventFor(MANAGER) as never)) as Loaded<
		typeof loadEmployeeHours
	>;
	expect(data.hours).toMatchObject({ employeeId: Number(employeeId), day: { workDate: TODAY } });
});

test('/horas/empleado/[empleado]/[semana]/[dia] opens that employee, week and day', async () => {
	const data = (await employeePath.load(
		eventFor(MANAGER, { empleado: employeeId, semana: '2026-07-20', dia: THURSDAY }) as never
	)) as Loaded<typeof loadEmployeeHours>;
	expect(data.hours).toMatchObject({ employeeId: Number(employeeId), day: { workDate: THURSDAY } });
	expect(data.hours?.week[0].workDate).toBe('2026-07-20');
});

test('an unknown employee or an invalid day in the path is a 404', async () => {
	const unknown = await failure(
		Promise.resolve(
			employeePath.load(
				eventFor(MANAGER, { empleado: '9999', semana: '2026-07-20', dia: THURSDAY }) as never
			)
		)
	);
	expect(isHttpError(unknown, 404)).toBe(true);
	const day = await failure(
		Promise.resolve(
			employeePath.load(
				eventFor(MANAGER, { empleado: employeeId, semana: '2026-07-20', dia: 'basura' }) as never
			)
		)
	);
	expect(isHttpError(day, 404)).toBe(true);
});

test('/horas/equipo opens the current week and /horas/equipo/[semana] the given one', async () => {
	const current = (await teamBare.load(eventFor(MANAGER) as never)) as Loaded<typeof loadTeamHours>;
	expect(current.weekStart).toBe('2026-07-27');
	const past = (await teamPath.load(
		eventFor(MANAGER, { semana: '2026-07-13' }) as never
	)) as Loaded<typeof loadTeamHours>;
	expect(past.weekStart).toBe('2026-07-13');
	const invalid = (await teamPath.load(eventFor(MANAGER, { semana: 'basura' }) as never)) as Loaded<
		typeof loadTeamHours
	>;
	expect(invalid.weekStart).toBe('2026-07-27');
});
