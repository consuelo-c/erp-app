import type { Cookies } from '@sveltejs/kit';

const CHOSEN_EMPLOYEE_COOKIE = 'chosen_employee';

export function rememberEmployee(chosen: string | null, cookies: Cookies): string | null {
	if (null === chosen) {
		return cookies.get(CHOSEN_EMPLOYEE_COOKIE) ?? null;
	}
	cookies.set(CHOSEN_EMPLOYEE_COOKIE, chosen, {
		httpOnly: true,
		secure: true,
		sameSite: 'lax',
		path: '/'
	});
	return chosen;
}
