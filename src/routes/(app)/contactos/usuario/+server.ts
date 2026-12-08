import { json } from '@sveltejs/kit';
import { POLICIES } from '$lib/roles';
import { requireRole } from '$lib/server/actor';
import { getDb } from '$lib/server/platform';
import { findWhatsappOwner } from '$lib/server/services/contacts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ locals, platform, url }) => {
	requireRole(locals.user, POLICIES.contacts);
	const db = getDb(platform);
	const input = {
		whatsapp: url.searchParams.get('usuario'),
		exceptId: url.searchParams.get('contacto')
	};
	return json({ owner: await findWhatsappOwner(db, input, locals.user) });
};
