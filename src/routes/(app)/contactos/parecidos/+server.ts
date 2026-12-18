import { json } from '@sveltejs/kit';
import { POLICIES } from '#lib/roles.ts';
import { requireRole } from '#lib/server/actor.ts';
import { getDb } from '#lib/server/platform.ts';
import { findContactsByName, findContactsByPhone } from '#lib/server/services/contacts.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ locals, platform, url }) => {
	requireRole(locals.user, POLICIES.contacts);
	const db = getDb(platform);
	const fullName = url.searchParams.get('nombre');
	const phone = url.searchParams.get('telefono');
	const [byName, byPhone] = await Promise.all([
		null === fullName ? [] : findContactsByName(db, { fullName }, locals.user),
		null === phone ? [] : findContactsByPhone(db, { phone }, locals.user)
	]);
	return json({ byName, byPhone });
};
