import { fail, redirect } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import { POLICIES } from '#lib/roles.ts';
import { hasAnyRole, requireRole } from '#lib/server/actor.ts';
import { getDb } from '#lib/server/platform.ts';
import { createContact, listContactLabels } from '#lib/server/services/contacts.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
	requireRole(locals.user, POLICIES.contacts);
	const db = getDb();
	const labels = await listContactLabels(db, locals.user);
	return { canEditLockedFields: hasAnyRole(locals.user, POLICIES.lockedContactFields), labels };
};

export const actions: Actions = {
	default: async ({ locals, request }) => {
		requireRole(locals.user, POLICIES.contacts);
		const db = getDb();
		const formData = await request.formData();
		const values = { ...Object.fromEntries(formData), labels: formData.getAll('labels') };
		const result = await createContact(db, values, locals.user);
		if (!result.ok) {
			return fail(400, { ...result, values });
		}
		redirect(303, `${resolve('/(app)/contactos')}?guardado`);
	}
};
