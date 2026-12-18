import { fail } from '@sveltejs/kit';
import { POLICIES } from '#lib/roles.ts';
import { requireRole } from '#lib/server/actor.ts';
import { getDb } from '#lib/server/platform.ts';
import { getBreB, updateBreB } from '#lib/server/services/settings.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, platform }) => {
	requireRole(locals.user, POLICIES.settings);
	return { breB: await getBreB(getDb(platform), locals.user) };
};

async function toDataUrl(file: File): Promise<string> {
	const base64 = Buffer.from(await file.arrayBuffer()).toString('base64');
	return `data:${file.type};base64,${base64}`;
}

export const actions: Actions = {
	default: async ({ locals, platform, request }) => {
		requireRole(locals.user, POLICIES.settings);
		const db = getDb(platform);
		const form = await request.formData();
		const key = String(form.get('key') ?? '');
		const file = form.get('qr');
		const current = await getBreB(db, locals.user);
		let qr = current.qr;
		if (file instanceof File && file.size > 0) {
			qr = await toDataUrl(file);
		} else if ('true' === form.get('clearQr')) {
			qr = '';
		}
		const result = await updateBreB(db, { qr, key }, locals.user);
		return result.ok
			? { saved: true, breB: { qr, key: key.trim() } }
			: fail(400, { message: result.message, errors: result.errors, key });
	}
};
