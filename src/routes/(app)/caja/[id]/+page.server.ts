import { error } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import { getSafeVolver } from '#lib/navigation.ts';
import { POLICIES } from '#lib/roles.ts';
import { hasAnyRole, requireRole, type Actor } from '#lib/server/actor.ts';
import { addNoteAction, changeNoteAction } from '#lib/server/note-actions.ts';
import { getDb } from '#lib/server/platform.ts';
import { getMovement, type MovementScreen } from '#lib/server/services/cash.ts';
import { getPersonWithTab } from '#lib/server/services/cash-handovers.ts';
import type { Actions, PageServerLoad, RequestEvent } from './$types';

async function readableMovement({ locals, params }: Omit<RequestEvent, 'route'>) {
	requireRole(locals.user, POLICIES.readsCashBook);
	const movement = await getMovement(getDb(), params.id, locals.user);
	if (null === movement) {
		error(404, 'Ese movimiento no existe');
	}
	return { movement, actor: locals.user };
}

function isFreeCashOut(movement: MovementScreen): boolean {
	const links = [movement.orderId, movement.receivableId, movement.settlement, movement.reverses];
	return links.every((link) => null === link) && movement.amount < 0 && 'CASH' === movement.method;
}

async function getEnvelopeAfterSaving(
	db: D1Database,
	movement: MovementScreen,
	actor: Actor
): Promise<{ name: string; amount: number; employeeId: number } | null> {
	if (
		!isFreeCashOut(movement) ||
		null === movement.holderEmployeeId ||
		!hasAnyRole(actor, POLICIES.readsCashTab)
	) {
		return null;
	}
	const person = await getPersonWithTab(db, movement.holderEmployeeId, actor);
	return null === person
		? null
		: { name: person.name, amount: person.balance, employeeId: person.employeeId };
}

export const load: PageServerLoad = async (event) => {
	const { movement, actor } = await readableMovement(event);
	const isJustRecorded = 'registrado' === event.url.searchParams.get('aviso');
	return {
		volver: getSafeVolver(event.url.searchParams.get('volver'), resolve('/(app)/caja')),
		movement,
		canOpenPayroll: hasAnyRole(actor, POLICIES.payroll),
		envelope: isJustRecorded ? await getEnvelopeAfterSaving(getDb(), movement, actor) : null
	};
};

export const actions: Actions = {
	agregarNota: async (event) => {
		await readableMovement(event);
		return addNoteAction(event, { subject: 'CASH_MOVEMENT', id: event.params.id });
	},
	cambiarNota: async (event) => {
		await readableMovement(event);
		return changeNoteAction(event);
	}
};
