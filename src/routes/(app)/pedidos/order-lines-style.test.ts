import { readFileSync } from 'node:fs';
import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import OrderLinesView from './OrderLines.svelte';

const style = (file: string) =>
	/<style>([\s\S]*)<\/style>/.exec(readFileSync(new URL(file, import.meta.url), 'utf8'))?.[1] ?? '';

const rule = (css: string, selector: string) =>
	new RegExp(`${selector.replace(/[.\\[\]()]/g, '\\$&')}\\s*\\{([^}]*)\\}`).exec(css)?.[1] ?? '';

test('the product picker tints the hovered and the keyboard-focused result', () => {
	const css = style('./ProductPicker.svelte');
	const tinted = rule(css, '.result.button-face:active:not(:disabled)');
	expect(css).toMatch(
		/\.result\.button-face:focus-visible,\s*\.result\.button-face:hover:not\(:disabled\),\s*\.result\.button-face:active:not\(:disabled\)\s*\{/
	);
	expect(tinted).toContain('background: var(--surface-highlight)');
});

test.each(['./ProductPicker.svelte', '../personal/nuevo/+page.svelte'])(
	'the search magnifier in %s paints above the input',
	(file) => {
		expect(rule(style(file), '.search > :global(.icon)')).toMatch(/z-index:\s*1;/);
	}
);

test('product lines render closed in the `lineas` group, with no code-driven open', () => {
	const line = (productId: number) => ({
		productId,
		name: `Silla ${productId}`,
		listPrice: 1000,
		qty: '2',
		unitPrice: '1.000'
	});
	const body = render(OrderLinesView, {
		props: {
			lines: [line(1), line(2)],
			products: [],
			rentalDays: 1,
			lineTotals: [2000, 2000],
			errorOf: () => undefined
		}
	}).body;
	const details = body.match(/<details[^>]*>/g) ?? [];
	expect(details).toHaveLength(2);
	for (const tag of details) {
		expect(tag).toContain('name="lineas"');
		expect(tag).not.toMatch(/\sopen/);
	}
});

test("the picker's result list keeps its scroll from chaining to the page behind", () => {
	expect(rule(style('./ProductPicker.svelte'), '.picker__list')).toContain(
		'overscroll-behavior: contain'
	);
});
