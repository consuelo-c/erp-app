import { redirect, type Cookies } from '@sveltejs/kit';
import { getTodaysDate } from '#lib/datetime.ts';
import { ONE_TIME_PARAMS } from '#lib/navigation.ts';

const LISTS = [
	'pedidos',
	'cotizaciones',
	'cuentas-de-cobro',
	'contactos',
	'productos',
	'caja',
	'nomina',
	'inventario',
	'entregas',
	'auditoria'
] as const;

const RESTORED_MARKER = 'restaurado';

const TRANSIENT = new Set([...ONE_TIME_PARAMS, 'movimiento']);

const DISPATCH_DAY_COOKIE = 'filters_despachos';

const OPTIONS = { httpOnly: true, secure: true, sameSite: 'lax', path: '/' } as const;

type List = (typeof LISTS)[number];

const filtersOf = (url: URL) => [...url.searchParams].filter(([key]) => !TRANSIENT.has(key));

/** Before the list's query: `?limpiar` and the redirect from a plain list URL. */
export function restoreFilters(list: List, url: URL, cookies: Cookies): void {
	const name = `filters_${list}`;
	if (url.searchParams.has('limpiar')) {
		cookies.delete(name, OPTIONS);
		redirect(307, url.pathname);
	}
	if (0 < filtersOf(url).length) {
		return;
	}
	const saved = cookies.get(name);
	if (saved) {
		const query = new URLSearchParams([
			...new URLSearchParams(saved),
			...[...url.searchParams].filter(([key]) => RESTORED_MARKER !== key),
			[RESTORED_MARKER, '']
		]);
		redirect(307, `${url.pathname}?${query}`);
	}
}

/** After the list's query resolves: a query that failed is never remembered. */
export function saveFilters(list: List, url: URL, cookies: Cookies): void {
	const filters = filtersOf(url);
	if (0 < filters.length) {
		cookies.set(`filters_${list}`, String(new URLSearchParams(filters)), OPTIONS);
	}
}

export function isRestored(url: URL): boolean {
	return url.searchParams.has(RESTORED_MARKER);
}

export function rememberDispatchDay(url: URL, cookies: Cookies): string | null {
	const today = getTodaysDate();
	const picked = url.searchParams.get('fecha');
	if (null !== picked) {
		cookies.set(DISPATCH_DAY_COOKIE, `${today}/${picked}`, OPTIONS);
		return picked;
	}
	const [savedOn, day] = (cookies.get(DISPATCH_DAY_COOKIE) ?? '').split('/');
	return today === savedOn ? (day ?? null) : null;
}

export function forgetFilters(cookies: Cookies): void {
	for (const name of [...LISTS.map((list) => `filters_${list}`), DISPATCH_DAY_COOKIE]) {
		cookies.delete(name, OPTIONS);
	}
}
