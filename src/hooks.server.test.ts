import type { RequestEvent } from '@sveltejs/kit';
import { describe, expect, it, vi } from 'vitest';
import { handle } from './hooks.server';

function call(url: string) {
	const event = {
		url: new URL(url),
		cookies: { get: () => undefined },
		locals: {},
		platform: undefined,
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
