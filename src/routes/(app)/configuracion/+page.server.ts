import { fail } from '@sveltejs/kit';
import { POLICIES } from '#lib/roles.ts';
import { requireRole } from '#lib/server/actor.ts';
import { getDb } from '#lib/server/platform.ts';
import {
	getSignature,
	getSystemSettings,
	updateSystemSettings
} from '#lib/server/services/settings.ts';
import type { SettingModule } from '#lib/settings.ts';
import type { Actions, PageServerLoad } from './$types';

const MODULES: SettingModule[] = ['COMPANY', 'QUOTES', 'RECEIVABLES'];

export const load: PageServerLoad = async ({ locals }) => {
	requireRole(locals.user, POLICIES.settings);
	const db = getDb();
	const [settings, signature] = await Promise.all([
		getSystemSettings(db, MODULES, locals.user),
		getSignature(db, locals.user)
	]);
	return { settings, signature };
};

export const actions: Actions = {
	default: async ({ locals, request }) => {
		requireRole(locals.user, POLICIES.settings);
		const db = getDb();
		const form = await request.formData();
		const signature = {
			file: form.get('signature'),
			isCleared: 'true' === form.get('clearSignature')
		};
		form.delete('signature');
		form.delete('clearSignature');
		const values = Object.fromEntries(form);
		const result = await updateSystemSettings(
			db,
			{ modules: MODULES, values, signature },
			locals.user
		);
		return result.ok ? { saved: true } : fail(400, { errors: result.errors, values });
	}
};
