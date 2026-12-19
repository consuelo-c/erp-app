import { POLICIES } from '#lib/roles.ts';
import { requireRole } from '#lib/server/actor.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = ({ locals }) => {
	requireRole(locals.user, POLICIES.anyLogin);
	return Response.json({ username: locals.user.username, roles: locals.user.roles });
};
