import type { Cookies } from '@sveltejs/kit';

const CHOSEN_EMPLOYEE_COOKIE = 'chosen_employee';

export function rememberEmployee(url: URL, cookies: Cookies): string | null {
	const chosen = url.searchParams.get('empleado');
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
