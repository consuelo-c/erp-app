import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

const style = (file: string) =>
	/<style>([\s\S]*)<\/style>/.exec(readFileSync(new URL(file, import.meta.url), 'utf8'))?.[1] ?? '';

const rule = (css: string, selector: string) =>
	new RegExp(`${selector.replace(/[.\\[\]()]/g, '\\$&')}\\s*\\{([^}]*)\\}`).exec(css)?.[1] ?? '';

test('the product picker tints the hovered and the keyboard-focused result', () => {
	const css = style('./OrderLines.svelte');
	const tinted = rule(css, '.result:focus-visible');
	expect(css).toMatch(/\.result:hover,\s*\.result:focus-visible\s*\{/);
	expect(tinted).toContain('background: var(--surface-highlight)');
});

// The magnifier is absolutely positioned before the input's positioned wrapper (SearchInput),
// so without a z-index the input's opaque background paints over it.
test.each([
	'./OrderLines.svelte',
	'../personal/nuevo/+page.svelte',
	'../inventario/nuevo/+page.svelte'
])('the search magnifier in %s paints above the input', (file) => {
	expect(rule(style(file), '.search > :global(.icon)')).toMatch(/z-index:\s*1;/);
});
