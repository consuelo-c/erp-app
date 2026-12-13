import type { Cookies } from '@sveltejs/kit';

const COOKIE = 'reschedule_warning';

function optionsFor(detailPath: string) {
	return { httpOnly: true, secure: true, sameSite: 'lax', path: detailPath, maxAge: 60 } as const;
}

export function rememberRescheduleWarning(
	cookies: Cookies,
	detailPath: string,
	warning: string
): void {
	cookies.set(COOKIE, warning, optionsFor(detailPath));
}

export function readRescheduleWarning(cookies: Cookies): string | null {
	return cookies.get(COOKIE) ?? null;
}

export function forgetRescheduleWarning(cookies: Cookies, detailPath: string): void {
	cookies.delete(COOKIE, optionsFor(detailPath));
}
