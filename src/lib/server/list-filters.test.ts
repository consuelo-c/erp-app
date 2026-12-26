import { isRedirect, type Cookies } from '@sveltejs/kit';
import { expect, test } from 'vitest';
import { getTodaysDate } from '#lib/datetime.ts';
import {
	forgetFilters,
	isRestored,
	rememberDispatchDay,
	restoreFilters,
	saveFilters
} from './list-filters';

type List = Parameters<typeof restoreFilters>[0];

/** A visit whose query resolves: restore, then save. */
function rememberFilters(list: List, url: URL, cookies: Cookies): void {
	restoreFilters(list, url, cookies);
	saveFilters(list, url, cookies);
}

function jar(): Cookies {
	const values = new Map<string, string>();
	return {
		get: (name: string) => values.get(name),
		set: (name: string, value: string) => void values.set(name, value),
		delete: (name: string) => void values.delete(name)
	} as unknown as Cookies;
}

function redirectOf(run: () => void): string | null {
	try {
		run();
		return null;
	} catch (thrown) {
		if (isRedirect(thrown)) {
			return thrown.location;
		}
		throw thrown;
	}
}

const at = (path: string) => new URL(path, 'https://erp.test');

test('a bare list goes back to its last filters, a notice kept, until ?limpiar', () => {
	const cookies = jar();
	expect(redirectOf(() => rememberFilters('pedidos', at('/pedidos'), cookies))).toBeNull();
	rememberFilters('pedidos', at('/pedidos?texto=luz&pagina=2'), cookies);

	expect(redirectOf(() => rememberFilters('pedidos', at('/pedidos'), cookies))).toBe(
		'/pedidos?texto=luz&pagina=2&restaurado='
	);
	expect(redirectOf(() => rememberFilters('contactos', at('/contactos'), cookies))).toBeNull();
	rememberFilters('contactos', at('/contactos?texto=&etiqueta=EMPLOYEE'), cookies);
	expect(redirectOf(() => rememberFilters('contactos', at('/contactos?guardado'), cookies))).toBe(
		'/contactos?texto=&etiqueta=EMPLOYEE&guardado=&restaurado='
	);

	expect(redirectOf(() => rememberFilters('pedidos', at('/pedidos?limpiar'), cookies))).toBe(
		'/pedidos'
	);
	expect(redirectOf(() => rememberFilters('pedidos', at('/pedidos'), cookies))).toBeNull();

	forgetFilters(cookies);
	expect(redirectOf(() => rememberFilters('contactos', at('/contactos'), cookies))).toBeNull();
});

test("Cuentas de cobro's issue-date range survives a trip to a cuenta, and ?limpiar clears it", () => {
	const cookies = jar();
	const list = (path: string) => () => rememberFilters('cuentas-de-cobro', at(path), cookies);
	list('/cuentas-de-cobro?desde=2026-11-01&hasta=2026-11-30&pendiente=1')();
	expect(redirectOf(list('/cuentas-de-cobro'))).toBe(
		'/cuentas-de-cobro?desde=2026-11-01&hasta=2026-11-30&pendiente=1&restaurado='
	);
	expect(redirectOf(list('/cuentas-de-cobro?limpiar'))).toBe('/cuentas-de-cobro');
	expect(redirectOf(list('/cuentas-de-cobro'))).toBeNull();
});

test("Despachos' day is remembered only on the day it was picked", () => {
	const cookies = jar();
	expect(rememberDispatchDay(at('/despachos/dia'), cookies)).toBeNull();
	expect(rememberDispatchDay(at('/despachos/dia?fecha=2026-07-10'), cookies)).toBe('2026-07-10');
	expect(rememberDispatchDay(at('/despachos/dia'), cookies)).toBe('2026-07-10');

	cookies.set('filters_despachos', '2026-07-09/2026-07-10', { path: '/' });
	expect(getTodaysDate()).not.toBe('2026-07-09');
	expect(rememberDispatchDay(at('/despachos/dia'), cookies)).toBeNull();
});

test('the restore marker marks the restored visit and is never saved', () => {
	const cookies = jar();
	rememberFilters('pedidos', at('/pedidos?texto=luz'), cookies);
	expect(isRestored(at('/pedidos?texto=luz'))).toBe(false);
	expect(isRestored(at('/pedidos?texto=luz&restaurado='))).toBe(true);

	rememberFilters('pedidos', at('/pedidos?texto=luz&restaurado='), cookies);
	expect(redirectOf(() => rememberFilters('pedidos', at('/pedidos?restaurado='), cookies))).toBe(
		'/pedidos?texto=luz&restaurado='
	);
	expect(cookies.get('filters_pedidos')).toBe('texto=luz');

	const bare = jar();
	expect(redirectOf(() => rememberFilters('pedidos', at('/pedidos?restaurado='), bare))).toBeNull();
	expect(bare.get('filters_pedidos')).toBeUndefined();
});

test('a list whose query throws leaves its saved filters as they were', async () => {
	const cookies = jar();
	rememberFilters('nomina', at('/nomina?texto=luz'), cookies);

	const visit = async (path: string, query: () => Promise<void>) => {
		restoreFilters('nomina', at(path), cookies);
		await query();
		saveFilters('nomina', at(path), cookies);
	};
	await expect(
		visit('/nomina?desde=&hasta=', () => Promise.reject(new Error('bad range')))
	).rejects.toThrow('bad range');
	expect(cookies.get('filters_nomina')).toBe('texto=luz');
	expect(redirectOf(() => restoreFilters('nomina', at('/nomina'), cookies))).toBe(
		'/nomina?texto=luz&restaurado='
	);

	await visit('/nomina?desde=&hasta=', () => Promise.resolve());
	expect(cookies.get('filters_nomina')).toBe('desde=&hasta=');
});
