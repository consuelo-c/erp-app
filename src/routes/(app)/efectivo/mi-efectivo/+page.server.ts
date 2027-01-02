// PROTOTYPE: the signed-in person's own statement. `?mock=1` swaps in fake data (dev only).
import { dev } from '$app/environment';
import { error } from '@sveltejs/kit';
import { POLICIES } from '#lib/roles.ts';
import { requireRole } from '#lib/server/actor.ts';
import { getDb } from '#lib/server/platform.ts';
import { getCashStatement, type CashStatement } from '#lib/server/services/cash-handovers.ts';
import type { PageServerLoad } from './$types';

const MOCK: CashStatement = {
	employeeId: 0,
	anchor: { kind: 'HANDOVER', date: '2026-10-09', counterpart: 'Marta Ríos' },
	opening: 40000,
	closing: 1015000,
	isOwn: true,
	allows: { record: null, count: 'No aplica', history: 'No aplica' },
	lines: [
		{
			kind: 'ORDER_PAYMENTS',
			total: 1200000,
			isOutgoing: false,
			rows: [
				{ key: 'a', date: '2026-10-12', text: 'Pedido 1042 · Andrea Gómez', amount: 700000, isCorrection: false },
				{ key: 'b', date: '2026-10-13', text: 'Pedido 1047 · Luis Mejía', amount: 500000, isCorrection: false }
			]
		},
		{
			kind: 'DEPOSITS_RECEIVED',
			total: 150000,
			isOutgoing: false,
			rows: [
				{ key: 'c', date: '2026-10-13', text: 'Depósito pedido 1047', amount: 150000, isCorrection: false }
			]
		},
		{ kind: 'HANDOVERS_RECEIVED', total: 0, isOutgoing: false, rows: [] },
		{ kind: 'OTHER_INCOME', total: 0, isOutgoing: false, rows: [] },
		{
			kind: 'DEPOSITS_RETURNED',
			total: 300000,
			isOutgoing: true,
			rows: [
				{ key: 'd', date: '2026-10-11', text: 'Devolución pedido 1031', amount: -300000, isCorrection: false }
			]
		},
		{
			kind: 'EXPENSES',
			total: 75000,
			isOutgoing: true,
			rows: [
				{ key: 'e', date: '2026-10-12', text: 'Gasolina', amount: -60000, isCorrection: false },
				{ key: 'f', date: '2026-10-14', text: 'Parqueadero', amount: -15000, isCorrection: true }
			]
		}
	]
};

export const load: PageServerLoad = async ({ locals, url }) => {
	if (dev && '1' === url.searchParams.get('mock')) {
		return { name: 'Juan Pérez (simulado)', statement: MOCK, mock: true };
	}
	requireRole(locals.user, POLICIES.readsCashTab);
	const employeeId = locals.user.employeeId;
	if (null === employeeId) {
		error(403, 'Su cuenta no tiene efectivo por entregar');
	}
	const statement = await getCashStatement(getDb(), { employee_id: employeeId }, locals.user);
	if (null === statement) {
		error(404, 'No tiene efectivo por entregar');
	}
	return { name: locals.user.username, statement, mock: false };
};
