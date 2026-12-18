import { json } from '@sveltejs/kit';
import { POLICIES } from '#lib/roles.ts';
import { requireRole } from '#lib/server/actor.ts';
import { getDb } from '#lib/server/platform.ts';
import { previewApproval } from '#lib/server/services/inventory.ts';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ locals, platform, request }) => {
	requireRole(locals.user, POLICIES.inventoryReview);
	const db = getDb(platform);
	return json(await previewApproval(db, await request.json(), locals.user));
};
