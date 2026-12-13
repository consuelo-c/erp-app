import type { Cookies } from '@sveltejs/kit';

export const RESCHEDULE_WARNING_COOKIE = 'reschedule_warning';

export function rescheduleWarningOptions(detailPath: string) {
	return { httpOnly: true, secure: true, sameSite: 'lax', path: detailPath, maxAge: 60 } as const;
}

export function readRescheduleWarning(cookies: Cookies): string | null {
	return cookies.get(RESCHEDULE_WARNING_COOKIE) ?? null;
}
