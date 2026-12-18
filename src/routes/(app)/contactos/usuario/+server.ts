import { json } from '@sveltejs/kit';
import { POLICIES } from '#lib/roles.ts';
import { requireRole } from '#lib/server/actor.ts';
import { getDb } from '#lib/server/platform.ts';
import { findWhatsappOwner } from '#lib/server/services/contacts.ts';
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
