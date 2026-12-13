import { error, fail, redirect } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import { getTodaysDate } from '$lib/datetime';
import { hasCashTab, POLICIES } from '$lib/roles';
import { requireRole, type Actor } from '$lib/server/actor';
import { getDb } from '$lib/server/platform';
import {
	editMovement,
	getMovement,
	getOffsetOriginal,
	recordMovement,
	recordOffset
} from '$lib/server/services/cash';
import { listPeopleWithTab } from '$lib/server/services/cash-handovers';
import {
	getPaymentForm,
	getReceivablePaymentForm,
	recordPayment
} from '$lib/server/services/payments';
import type { Actions, PageServerLoad, RequestEvent } from './$types';
import { getReceivableReturnHref, getReturnHref, withPayment } from './volver';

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
		today: form.today,
		volver: getReceivableReturnHref(form.receivable.id),
		hasCashTab: hasCashTab(user.roles)
	};
}

/** Caja's own movements: no order or cuenta, a free movement or one `movimiento` in `modo`. */
function isCajaVisit(url: URL): boolean {
	return null === url.searchParams.get('pedido') && null === url.searchParams.get('cuenta');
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

async function loadMovement(platform: App.Platform | undefined, url: URL, user: Actor) {
	const mode = movementModeOf(url);
	requireRole(user, 'editar' === mode ? POLICIES.editsMovements : POLICIES.managesCash);
	const db = getDb(platform);
	const movement = url.searchParams.get('movimiento');
	const volver = cajaHref(movement);
	if ('editar' === mode) {
		const found = await loadEditable(db, movement, user);
		return { movementMode: mode, today: getTodaysDate(), movement: found, volver } as const;
	}
	return {
		movementMode: mode,
		today: getTodaysDate(),
		people: await listPeopleWithTab(db, user),
		original: 'corregir' === mode ? await loadOriginal(db, movement, user) : null,
		volver
	} as const;
}

export const load: PageServerLoad = async ({ locals, platform, url }) => {
	requireRole(locals.user, POLICIES.anyLogin);
	if (isCajaVisit(url)) {
		return loadMovement(platform, url, locals.user);
	}
	const cuenta = url.searchParams.get('cuenta');
	if (null !== cuenta) {
		return loadReceivable(getDb(platform), cuenta, locals.user);
	}
	const pedido = url.searchParams.get('pedido');
	if (null === pedido) {
		error(404, 'Falta el pedido');
	}
	const form = await getPaymentForm(getDb(platform), { pedido }, locals.user);
	if (null === form) {
		error(404, 'Ese pedido no existe');
	}
	const volver = getReturnHref(url.searchParams.get('volver'), {
		orderId: form.order.id,
		roles: locals.user.roles
	});
	return {
		...form,
		movementMode: null,
		receivable: null,
		volver,
		hasCashTab: hasCashTab(locals.user.roles)
	};
};

async function saveMovement(
	{ platform, request, url }: Pick<RequestEvent, 'platform' | 'request' | 'url'>,
	user: Actor
) {
	const mode = movementModeOf(url);
	requireRole(user, 'editar' === mode ? POLICIES.editsMovements : POLICIES.managesCash);
	const db = getDb(platform);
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

export const actions: Actions = {
	default: async ({ locals, platform, request, url }) => {
		requireRole(locals.user, POLICIES.anyLogin);
		if (isCajaVisit(url)) {
			return saveMovement({ platform, request, url }, locals.user);
		}
		const cuenta = url.searchParams.get('cuenta');
		if (null !== cuenta) {
			const result = await recordPayment(
				getDb(platform),
				{ ...Object.fromEntries(await request.formData()), cuenta },
				locals.user
			);
			if (!result.ok) {
				return fail(400, { message: result.message, errors: result.errors });
			}
			redirect(303, withPayment(getReceivableReturnHref(Number(cuenta)), result.id));
		}
		const pedido = url.searchParams.get('pedido');
		const values = { ...Object.fromEntries(await request.formData()), pedido };
		const result = await recordPayment(getDb(platform), values, locals.user);
		if (!result.ok) {
			return fail(400, { message: result.message, errors: result.errors });
		}
		const volver = getReturnHref(url.searchParams.get('volver'), {
			orderId: Number(pedido),
			roles: locals.user.roles
		});
		redirect(303, withPayment(volver, result.id));
	}
};
