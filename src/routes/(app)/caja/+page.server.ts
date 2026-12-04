import { error } from '@sveltejs/kit';
import { POLICIES } from '$lib/roles';
import { requireRole, type Actor } from '$lib/server/actor';
import { rememberFilters } from '$lib/server/list-filters';
import { addNoteAction, changeNoteAction } from '$lib/server/note-actions';
import { getDb } from '$lib/server/platform';
import { getCashBook, getMovement } from '$lib/server/services/cash';
import type { Actions, PageServerLoad } from './$types';

// The filters live in the URL, so a filtered book can be shared and reloaded: `?desde=`, `?hasta=`
// (this month by default), `?tipo=`, `?concepto=` (repeated for several), `?metodo=`, `?pedido=`,
// `?empleado=`, `?minimo=`, `?maximo=` and `?texto=`. `?movimiento=` opens one movement's detail
// over them: its own view on a phone, a side panel on a desktop.
export const load: PageServerLoad = async ({ cookies, locals, platform, url }) => {
	requireRole(locals.user, POLICIES.managesCash);
	rememberFilters('caja', url, cookies);
	const db = getDb(platform);
	const params = url.searchParams;
	const input = {
		from: params.get('desde'),
		to: params.get('hasta'),
		direction: params.get('tipo'),
		concepts: params.getAll('concepto'),
		method: params.get('metodo'),
		order: params.get('pedido'),
		employee: params.get('empleado'),
		min: params.get('minimo'),
		max: params.get('maximo'),
		text: params.get('texto')
	};
	const [book, movement] = await Promise.all([
		getCashBook(db, input, locals.user),
		params.has('movimiento') ? findMovement(db, params.get('movimiento'), locals.user) : null
	]);
	return { book, movement };
};

async function findMovement(db: D1Database, id: string | null, actor: Actor | null) {
	const movement = await getMovement(db, id, actor);
	if (null === movement) {
		error(404, 'Ese movimiento no existe');
	}
	return movement;
}

// The movement's notas: its detail's dialogs post here, the movement's id in the form.
export const actions: Actions = {
	agregarNota: async (event) => {
		requireRole(event.locals.user, POLICIES.managesCash);
		return addNoteAction(event, { subject: 'CASH_MOVEMENT' });
	},
	cambiarNota: async (event) => {
		requireRole(event.locals.user, POLICIES.managesCash);
		return changeNoteAction(event);
	}
};
