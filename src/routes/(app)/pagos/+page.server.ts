import { error, fail, redirect } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import { getTodaysDate } from '#lib/datetime.ts';
import { hasCashTab, POLICIES } from '#lib/roles.ts';
import { requireRole, type Actor } from '#lib/server/actor.ts';
import { getDb } from '#lib/server/platform.ts';
import {
	editMovement,
	getMovement,
	getOffsetOriginal,
	recordMovement,
	recordOffset
} from '#lib/server/services/cash.ts';
import { getMovementCuadreCheck, listPeopleWithTab } from '#lib/server/services/cash-handovers.ts';
import {
	getNextCollectConcept,
	getPaymentForm,
	getPayrollPaymentForm,
	getReceivablePaymentForm,
	recordPayment
} from '#lib/server/services/payments.ts';
import type { Actions, PageServerLoad, RequestEvent } from './$types';
import {
	collectConceptOf,
	getCollectNextHref,
	getPayrollReturnHref,
	getReceivableReturnHref,
	getReturnHref,
	withPayment
} from './volver';

async function loadPayroll(db: D1Database, liquidacion: string, user: Actor) {
	requireRole(user, POLICIES.payroll);
	const form = await getPayrollPaymentForm(db, { liquidacion }, user);
	if (null === form) {
		error(404, 'Esa liquidación no existe');
	}
	return {
		movementMode: 'liquidacion',
		volver: getPayrollReturnHref(form.run.id),
		...form
	} as const;
}

async function loadReceivable(db: D1Database, cuenta: string, user: Actor) {
	const form = await getReceivablePaymentForm(db, { cuenta }, user);
	if (null === form) {
		error(404, 'Esa cuenta de cobro no existe');
	}
	return {
		movementMode: null,
		order: null,
		receivable: form.receivable,
		offer: form.offer,
		options: form.options,
		activeIncidents: [],
		latestCuadre: form.latestCuadre,
		today: form.today,
		collectConcept: null,
		volver: getReceivableReturnHref(form.receivable.id),
		hasCashTab: hasCashTab(user.roles)
	};
}

function isCajaVisit(url: URL): boolean {
	return ['pedido', 'cuenta', 'liquidacion'].every(
		(target) => null === url.searchParams.get(target)
	);
}

function movementModeOf(url: URL): 'registrar' | 'corregir' | 'editar' {
	const movement = url.searchParams.get('movimiento');
	if (null === movement) {
		return 'registrar';
	}
	const mode = url.searchParams.get('modo');
	if ('corregir' !== mode && 'editar' !== mode) {
		error(404, 'Falta el modo');
	}
	return mode;
}

function cajaHref(movement: string | null): string {
	return null === movement ? resolve('/(app)/caja') : resolve('/(app)/caja/[id]', { id: movement });
}

async function loadEditable(db: D1Database, movement: string | null, user: Actor) {
	const found = await getMovement(db, movement, user);
	if (null === found) {
		error(404, 'Ese movimiento no existe');
	}
	if (null !== found.allows.edit) {
		error(400, found.allows.edit);
	}
	return found;
}

async function loadOriginal(db: D1Database, movement: string | null, user: Actor) {
	const offset = await getOffsetOriginal(db, movement, user);
	if (null === offset) {
		error(404, 'Ese movimiento no existe');
	}
	if ('ok' in offset) {
		error(400, offset.message);
	}
	return offset;
}

async function loadMovement(url: URL, user: Actor) {
	const mode = movementModeOf(url);
	requireRole(user, 'editar' === mode ? POLICIES.editsMovements : POLICIES.managesCash);
	const db = getDb();
	const movement = url.searchParams.get('movimiento');
	const volver = cajaHref(movement);
	if ('editar' === mode) {
		const found = await loadEditable(db, movement, user);
		const cuadreCheck = await getMovementCuadreCheck(db, found);
		return {
			movementMode: mode,
			today: getTodaysDate(),
			movement: found,
			...cuadreCheck,
			volver
		} as const;
	}
	return {
		movementMode: mode,
		today: getTodaysDate(),
		people: await listPeopleWithTab(db, user),
		original: 'corregir' === mode ? await loadOriginal(db, movement, user) : null,
		volver
	} as const;
}

async function loadOrder(db: D1Database, url: URL, user: Actor) {
	const pedido = url.searchParams.get('pedido');
	if (null === pedido) {
		error(404, 'Falta el pedido');
	}
	const form = await getPaymentForm(db, { pedido }, user);
	if (null === form) {
		error(404, 'Ese pedido no existe');
	}
	const volver = getReturnHref(url.searchParams.get('volver'), {
		orderId: form.order.id,
		roles: user.roles
	});
	return {
		...form,
		movementMode: null,
		receivable: null,
		collectConcept: collectConceptOf(url.searchParams.get('cobrar')),
		volver,
		hasCashTab: hasCashTab(user.roles)
	};
}

export const load: PageServerLoad = async ({ locals, url }) => {
	requireRole(locals.user, POLICIES.anyLogin);
	if (isCajaVisit(url)) {
		return loadMovement(url, locals.user);
	}
	const liquidacion = url.searchParams.get('liquidacion');
	if (null !== liquidacion) {
		return loadPayroll(getDb(), liquidacion, locals.user);
	}
	const cuenta = url.searchParams.get('cuenta');
	if (null !== cuenta) {
		return loadReceivable(getDb(), cuenta, locals.user);
	}
	return loadOrder(getDb(), url, locals.user);
};

async function saveMovement({ request, url }: Pick<RequestEvent, 'request' | 'url'>, user: Actor) {
	const mode = movementModeOf(url);
	requireRole(user, 'editar' === mode ? POLICIES.editsMovements : POLICIES.managesCash);
	const db = getDb();
	const movement = url.searchParams.get('movimiento');
	const values = Object.fromEntries(await request.formData());
	let result;
	if ('editar' === mode) {
		result = await editMovement(db, { ...values, id: movement }, user);
	} else if ('corregir' === mode) {
		result = await recordOffset(db, { ...values, reverses_id: movement }, user);
	} else {
		result = await recordMovement(db, values, user);
	}
	if (!result.ok) {
		return fail(400, { message: result.message, errors: result.errors });
	}
	const notice = 'editar' === mode ? 'editado' : 'registrado';
	redirect(303, `${cajaHref(String(result.id))}?aviso=${notice}`);
}

type LinkedTarget = { key: 'cuenta' | 'liquidacion'; id: string; volver: string };

async function saveLinked(
	{ request }: Pick<RequestEvent, 'request'>,
	user: Actor,
	{ key, id, volver }: LinkedTarget
) {
	const values = { ...Object.fromEntries(await request.formData()), [key]: id };
	const result = await recordPayment(getDb(), values, user);
	if (!result.ok) {
		return fail(400, { message: result.message, errors: result.errors });
	}
	redirect(303, withPayment(volver, result.id));
}

function linkedTargetOf(url: URL): LinkedTarget | null {
	const liquidacion = url.searchParams.get('liquidacion');
	if (null !== liquidacion) {
		const volver = getPayrollReturnHref(Number(liquidacion));
		return { key: 'liquidacion', id: liquidacion, volver };
	}
	const cuenta = url.searchParams.get('cuenta');
	const volver = getReceivableReturnHref(Number(cuenta));
	return null === cuenta ? null : { key: 'cuenta', id: cuenta, volver };
}

export const actions: Actions = {
	default: async (event) => {
		const { locals, request, url } = event;
		requireRole(locals.user, POLICIES.anyLogin);
		if (isCajaVisit(url)) {
			return saveMovement({ request, url }, locals.user);
		}
		const target = linkedTargetOf(url);
		if (null !== target) {
			return saveLinked(event, locals.user, target);
		}
		const pedido = url.searchParams.get('pedido');
		const posted = Object.fromEntries(await request.formData());
		const values = { ...posted, pedido };
		const db = getDb();
		const result = await recordPayment(db, values, locals.user);
		if (!result.ok) {
			return fail(400, { message: result.message, errors: result.errors });
		}
		const orderId = Number(pedido);
		const volver = getReturnHref(url.searchParams.get('volver'), {
			orderId,
			roles: locals.user.roles
		});
		const next = await getNextCollectConcept(db, { pedido, saved: posted.mode }, locals.user);
		redirect(
			303,
			null === next ? withPayment(volver, result.id) : getCollectNextHref(orderId, next, volver)
		);
	}
};
