import { error } from '@sveltejs/kit';
import { POLICIES } from '#lib/roles.ts';
import { requireRole } from '#lib/server/actor.ts';
import { getDb } from '#lib/server/platform.ts';
import { getCountSheetProduct } from '#lib/server/services/inventory.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ locals, params }) => {
	requireRole(locals.user, POLICIES.inventoryCount);
	const read = await getCountSheetProduct(getDb(), { productId: Number(params.id) }, locals.user);
	if (null === read) {
		error(404, 'Ese producto no existe');
	}
	return Response.json(read);
};
