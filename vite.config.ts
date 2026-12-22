import { defineConfig } from 'vitest/config';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import adapter from '@sveltejs/adapter-cloudflare';
import { sveltekit } from '@sveltejs/kit/vite';

// adapter-cloudflare looks for .dev.vars next to .svelte-kit/cloudflare/wrangler.json, not at the root
if (existsSync('.dev.vars')) {
	process.loadEnvFile('.dev.vars');
}

export default defineConfig({
	plugins: [
		sveltekit({
			compilerOptions: {
				runes: ({ filename }) =>
					filename.split(/[/\\]/).includes('node_modules') ? undefined : true
			},
			adapter: 'true' === process.env.VITEST ? undefined : adapter(),
			paths: { relative: false }
		})
	],
	test: {
		expect: { requireAssertions: true },
		projects: [
			{
				extends: './vite.config.ts',
				test: {
					name: 'server',
					alias: {
						'cloudflare:workers': fileURLToPath(
							new URL('./src/lib/server/test-workers.ts', import.meta.url)
						)
					},
					setupFiles: ['./src/lib/server/test-page-state.ts'],
					environment: 'node',
					include: [
						'src/**/*.{test,spec}.{js,ts}',
						'scripts/**/*.test.js',
						'.claude/hooks/*.test.js'
					],
					exclude: ['src/**/*.svelte.{test,spec}.{js,ts}']
				}
			}
		]
	}
});
