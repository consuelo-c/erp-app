import { POLICIES } from '#lib/roles.ts';
import { requireRole } from '#lib/server/actor.ts';
import { renderHelp } from '#lib/server/markdown.ts';
import { getDb } from '#lib/server/platform.ts';
import { getHelp } from '#lib/server/services/settings.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
	requireRole(locals.user, POLICIES.anyLogin);
	const db = getDb();
	const { text, updatedAt } = await getHelp(db, locals.user);
	return { help: renderHelp(text), updatedAt };
};
