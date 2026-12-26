import type { RequestEvent } from '@sveltejs/kit';
import { describe, expect, it, vi } from 'vitest';
import { handle, handleError } from './hooks.server';

function call(url: string) {
	const event = {
		url: new URL(url),
		cookies: { get: () => undefined },
		locals: {},
		route: { id: null }
	} as unknown as RequestEvent;
	const resolve = vi.fn(async () => new Response('ok'));
	return { response: handle({ event, resolve }), resolve };
}

describe('handle', () => {
	it('refuses a path starting with // before resolving it (GHSA-pfhg-q3qv-9q6r)', async () => {
		const { response, resolve } = call('https://app.consueloc.com//evil.example/login');

		expect((await response).status).toBe(404);
		expect(resolve).not.toHaveBeenCalled();
	});

	it('resolves an ordinary path', async () => {
		const { response, resolve } = call('https://app.consueloc.com/login');

		expect((await response).status).toBe(200);
		expect(resolve).toHaveBeenCalledOnce();
	});
});

describe('handleError', () => {
	const event = {} as RequestEvent;

	it('gives an unexpected throw a Spanish message', () => {
		const result = handleError({ kind: 'unknown', error: new Error('D1_ERROR: boom'), event });

		expect(result).toEqual({ message: 'Algo salió mal. Vuelve a intentarlo.' });
	});

	it('keeps the message of an error raised on purpose', () => {
		const result = handleError({
			kind: 'app',
			error: { status: 404, message: 'Ese empleado no existe' },
			event
		});

		expect(result).toBeUndefined();
	});
});
