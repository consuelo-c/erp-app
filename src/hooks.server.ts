import type { Handle, RequestEvent } from '@sveltejs/kit';
import type { Actor } from '#lib/server/actor.ts';
import { validateSession } from '#lib/server/services/auth.ts';
import {
	deleteSessionCookie,
	SESSION_COOKIE,
	setSessionCookie
} from '#lib/server/session-cookie.ts';

const CLIENT_ROUTES = new Set(['/', '/mi-pedido/[token]', '/mi-cotizacion/[token]']);

async function resolveUser(event: RequestEvent): Promise<Actor | null> {
	const token = event.cookies.get(SESSION_COOKIE);
	if (undefined === token || undefined === event.platform) {
		return null;
	}
	const session = await validateSession(event.platform.env.DB, token);
	if (null === session) {
		deleteSessionCookie(event.cookies);
		return null;
	}
	setSessionCookie(event.cookies, token, session.expiresAt);
	return session.actor;
}

function isProtocolRelativePath(url: URL): boolean {
	return url.pathname.startsWith('//');
}

export const handle: Handle = async ({ event, resolve }) => {
	if (isProtocolRelativePath(event.url)) {
		return new Response('Not found', { status: 404 });
	}
	event.locals.user = await resolveUser(event);
	const response = await resolve(event);
	if (CLIENT_ROUTES.has(event.route.id ?? '')) {
		response.headers.set('Referrer-Policy', 'no-referrer');
		response.headers.set('X-Robots-Tag', 'noindex');
		response.headers.set('Cache-Control', 'private, no-store');
	}
	return response;
};
