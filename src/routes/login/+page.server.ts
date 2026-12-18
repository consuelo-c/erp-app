import { fail, redirect } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import { fieldsRefusal, messageRefusal } from '#lib/server/result.ts';
import { getEnv } from '#lib/server/platform.ts';
import { logIn } from '#lib/server/services/auth.ts';
import { setSessionCookie } from '#lib/server/session-cookie.ts';
import type { Actions } from './$types';

export const actions: Actions = {
	default: async ({ request, platform, cookies, getClientAddress }) => {
		const env = getEnv(platform);
		const credentials = Object.fromEntries(await request.formData());
		const username = String(credentials.username ?? '');
		const missing = {
			...('' === username.trim() && { username: 'Escribe tu usuario' }),
			...('' === String(credentials.password ?? '') && { password: 'Escribe tu contraseña' })
		};
		if (0 < Object.keys(missing).length) {
			return fail(400, { username, invalid: false, ...fieldsRefusal(missing) });
		}
		const session = await logIn(env.DB, credentials, {
			secrets: { pepper: env.PASSWORD_PEPPER, adminPassword: env.ADMIN_PASSWORD },
			request: { ip: getClientAddress(), userAgent: request.headers.get('user-agent') }
		});
		if (null === session) {
			return fail(400, {
				username,
				invalid: true,
				...messageRefusal('Usuario o contraseña incorrectos')
			});
		}
		setSessionCookie(cookies, session.token, session.expiresAt);
		redirect(303, resolve('/despachos'));
	}
};
