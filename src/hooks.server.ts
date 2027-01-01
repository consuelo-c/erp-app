import type { RequestEvent } from '@sveltejs/kit';
import type { Handle, HandleServerError } from '@sveltejs/kit/hooks';
import { UNEXPECTED_ERROR_MESSAGE } from '#lib/unexpected-error.ts';
import type { Actor } from '#lib/server/actor.ts';
import { getDb } from '#lib/server/platform.ts';
import { validateSession } from '#lib/server/services/auth.ts';
import {
	deleteSessionCookie,
	SESSION_COOKIE,
	setSessionCookie
} from '#lib/server/session-cookie.ts';

const CLIENT_ROUTES = new Set([
	'/',
	'/mi-pedido/[token]',
	'/mi-cotizacion/[token]',
	'/mi-cuenta-de-cobro/[token]'
]);

async function resolveUser(event: RequestEvent): Promise<Actor | null> {
	const token = event.cookies.get(SESSION_COOKIE);
	if (undefined === token) {
		return null;
	}
	const session = await validateSession(getDb(), token);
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

export const handleError: HandleServerError = ({ kind }) => {
	if ('unknown' === kind) {
		return { message: UNEXPECTED_ERROR_MESSAGE };
	}
};
