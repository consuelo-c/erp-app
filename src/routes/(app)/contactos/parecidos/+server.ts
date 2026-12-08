import { json } from '@sveltejs/kit';
import { POLICIES } from '$lib/roles';
import { requireRole } from '$lib/server/actor';
import { getDb } from '$lib/server/platform';
import { findContactsByName, findContactsByPhone } from '$lib/server/services/contacts';
import type { RequestHandler } from './$types';

// The create forms ask, once «Nombre» (`?nombre=`) or «Teléfono» (`?telefono=`) is left, which
// contacts look like the one being typed, to warn under the field. A missing one finds nothing.
export const GET: RequestHandler = async ({ locals, platform, url }) => {
	requireRole(locals.user, POLICIES.contacts);
	const db = getDb(platform);
	const [byName, byPhone] = await Promise.all([
		findContactsByName(db, { fullName: url.searchParams.get('nombre') }, locals.user),
		findContactsByPhone(db, { phone: url.searchParams.get('telefono') }, locals.user)
	]);
	return json({ byName, byPhone });
};
