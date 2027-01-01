import { env } from 'cloudflare:workers';

export function getEnv(): Env {
	return env;
}

export function getDb(): D1Database {
	return env.DB;
}

export function getBrowser(): BrowserRun {
	return env.BROWSER;
}
