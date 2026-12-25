import { render } from 'svelte/server';
import { expect, test, vi } from 'vitest';
import ErrorPage from './+error.svelte';

const state = vi.hoisted(() => ({
	page: { status: 404, url: new URL('http://localhost/pedidos/999'), error: { message: 'No' } }
}));
vi.mock('$app/state', () => state);

function backHref(pathname: string): string | undefined {
	state.page.url = new URL(`http://localhost${pathname}`);
	return render(ErrorPage).body.match(/<a [^>]*href="([^"]*)"/)?.[1];
}

test('Volver goes to the section of the failed URL, or to Despachos', () => {
	expect(backHref('/pedidos/999')).toBe('/pedidos');
	expect(backHref('/horas/equipo/2026-W10')).toBe('/horas/equipo');
	expect(backHref('/ayuda/x')).toBe('/despachos');
	expect(backHref('/no-existe')).toBe('/despachos');
});
