import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { expect, test } from 'vitest';

const css = readFileSync('src/app.css', 'utf8');
const root = css.slice(css.indexOf(':root {'), css.indexOf('\n}', css.indexOf(':root {')));
const tokens = new Map(
	[...root.matchAll(/--([\w-]+):\s*([^;]+);/g)].map(([, name, value]) => [name, value.trim()])
);

// The brand's values, from the Phase 54 spec and `consuelo-c/branding`.
const PALETTE: Record<string, string> = {
	'brand-yellow': '#ffd313',
	'brand-yellow-hover': '#f0c000',
	'brand-yellow-pressed': '#ddae00',
	'brand-yellow-tint': '#fff6d1',
	ink: '#4a4038',
	'ink-soft': '#655a50',
	'ink-deep': '#2e2620',
	white: '#ffffff',
	ivory: '#fcfcfa',
	sand: '#ece8e0',
	line: '#7e7366',
	'line-soft': '#dad4ca',
	placeholder: '#6e655b',
	bronze: '#7a5800',
	'success-fg': '#2c6a34',
	'success-bg': '#e6f2e3',
	'warning-fg': '#7a4b00',
	'warning-bg': '#fff0c7',
	'error-fg': '#a3281c',
	'error-bg': '#fce9e4',
	'info-fg': '#1f5a85',
	'info-bg': '#e3eef6',
	'copper-fg': '#8a3f12',
	'copper-bg': '#f8e8dc',
	'teal-fg': '#1d5e5a',
	'teal-bg': '#dff0ec',
	'plum-fg': '#5e3a6e',
	'plum-bg': '#eee6f2'
};

const REMOVED = [
	'brand-ink',
	'brand-white',
	'neutral-0',
	'neutral-50',
	'neutral-200',
	'neutral-300',
	'neutral-400',
	'neutral-500',
	'neutral-600',
	'neutral-800',
	'neutral-900',
	'sand-hover',
	'sand-tint',
	'violet-fg',
	'violet-bg',
	'warning-border',
	'status-draft-bg',
	'status-draft-fg',
	'status-confirmed-dot',
	'status-confirmed-border'
];

const hex = (value: string | undefined) => {
	const short = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(value ?? '');
	return (
		short ? `#${short[1]}${short[1]}${short[2]}${short[2]}${short[3]}${short[3]}` : value
	)?.toLowerCase();
};

test("the stylesheet's palette holds the brand's values", () => {
	for (const [name, value] of Object.entries(PALETTE)) {
		expect(hex(tokens.get(name)), `--${name}`).toBe(value);
	}
});

test('the old primitive tokens are gone', () => {
	for (const name of REMOVED) {
		expect(tokens.has(name), `--${name}`).toBe(false);
	}
	expect(hex(tokens.get('sand'))).toBe('#ece8e0');
});

test('semantic tokens point at the new palette', () => {
	const expected: Record<string, string> = {
		'surface-page': 'var(--ivory)',
		'surface-card': 'var(--white)',
		'surface-subtle': 'var(--sand)',
		'surface-sidebar': 'var(--ink-deep)',
		'surface-highlight': 'var(--brand-yellow-tint)',
		'text-body': 'var(--ink)',
		'text-secondary': 'var(--ink-soft)',
		'control-bg': 'var(--white)',
		'control-border': 'var(--line)',
		link: 'var(--bronze)',
		'selected-bg': 'var(--ink)',
		'focus-ring': '0 0 0 2px var(--surface-page), 0 0 0 4px var(--bronze)'
	};
	for (const [name, value] of Object.entries(expected)) {
		expect(tokens.get(name), `--${name}`).toBe(value);
	}
	for (const name of [
		'field-border',
		'field-shadow',
		'button-ledge',
		'disabled-bg',
		'disabled-border',
		'disabled-fg',
		'print-ink',
		'print-paper'
	]) {
		expect(tokens.has(name), `--${name}`).toBe(true);
	}
});

test('each order status has a color pair and the draft status is gone', () => {
	for (const status of [
		'confirmed',
		'picked',
		'out-delivery',
		'delivered',
		'out-pickup',
		'completed',
		'cancelled'
	]) {
		expect(tokens.has(`status-${status}-fg`), status).toBe(true);
		expect(tokens.has(`status-${status}-bg`), status).toBe(true);
	}
	expect(tokens.get('status-completed-fg')).toBe('var(--ink)');
	expect(tokens.get('status-completed-bg')).toBe('var(--sand)');
});

test('titles use Fraunces at 600, numbers and everything else Public Sans', () => {
	expect(tokens.get('font-sans')).toMatch(/^'Public Sans'/);
	expect(tokens.get('font-serif')).toMatch(/^'Fraunces'/);
	for (const name of ['screen-title', 'section-title']) {
		expect(tokens.get(`type-${name}`), name).toMatch(/^600 .*var\(--font-serif\)$/);
	}
	for (const name of ['amount', 'total', 'net']) {
		expect(tokens.get(`type-${name}`), name).toMatch(/^600 .*var\(--font-sans\)$/);
	}
	expect(tokens.get('type-body')).toContain('var(--font-sans)');
});

test('the base text size is 16px', () => {
	expect(tokens.get('text-base')).toBe('16px');
	expect(tokens.get('type-body')).toMatch(/^400 16px\//);
	expect(tokens.get('type-form-label')).toMatch(/^500 16px\//);
});

const FONT_SOURCES = [...sources('src'), 'src/app.css', 'src/app.html'];
const OTHER_FAMILY = /["']|monospace|ui-|system-ui|Georgia|Arial|Helvetica|Courier|Menlo/i;

function fontDeclarations(path: string) {
	const text = readFileSync(path, 'utf8').replace(/@font-face\s*\{[^}]*\}/g, '');
	return [...text.matchAll(/(?<![\w-])(font(?:-family)?:[^;}]*)[;}]/g)].map(([, declaration]) => ({
		path,
		declaration: declaration.trim(),
		family: declaration.replace(/^font(?:-family)?:\s*/, '').trim()
	}));
}

test('only two custom fonts exist, Fraunces and Public Sans, plus the system monospace', () => {
	const fontFaces = [...css.matchAll(/@font-face\s*\{[^}]*font-family:\s*([^;]+);/g)].map(
		([, family]) => family.replace(/["']/g, '').trim()
	);
	expect(new Set(fontFaces)).toEqual(new Set(['Public Sans', 'Fraunces']));
	expect(tokens.get('font-mono')).toBe('ui-monospace, monospace');
	const strayFamilies = FONT_SOURCES.flatMap(fontDeclarations)
		.filter(
			({ family }) => OTHER_FAMILY.test(family) && !/^var\(--font-(sans|serif|mono)\)$/.test(family)
		)
		.map(({ path, declaration }) => `${path}: ${declaration}`);
	const strayClasses = FONT_SOURCES.filter((path) =>
		/(?<![-\w])font-(?:mono|sans)\b/.test(read(path))
	);
	expect([...strayFamilies, ...strayClasses]).toEqual([]);
});

test('Fraunces sets only titles, never a number', () => {
	const offenders = [...sources('src'), 'src/app.css']
		.flatMap((path) =>
			[...read(path).matchAll(/([^{}]*)\{([^{}]*)\}/g)].map(([, selector, body]) => ({
				path,
				selector: selector.trim(),
				body
			}))
		)
		.filter(({ body }) => /var\(--font-serif\)/.test(body))
		.filter(({ selector }) => /amount|total|net|number|figure|money|price/i.test(selector))
		.map(({ path, selector }) => `${path}: ${selector}`);
	expect(offenders).toEqual([]);
});

test('the page color fills the whole viewport, behind the content', () => {
	expect(css).toMatch(/(?:^|\n)html \{[^}]*background: var\(--surface-page\)/);
	expect(css).toMatch(/(?:^|\n)html \{[^}]*min-height: 100%/);
});

test('form controls inherit the page font instead of the browser default', () => {
	expect(css).toMatch(/(?:^|\n)button,\ninput,\nselect,\ntextarea \{[^}]*font: inherit/);
});

test('the fonts are self-hosted with their license and Work Sans is gone', () => {
	for (const file of ['PublicSans-Variable.woff2', 'Fraunces-SemiBold.woff2', 'OFL.txt']) {
		expect(existsSync(`static/fonts/${file}`), file).toBe(true);
	}
	expect(readdirSync('static/fonts').filter((file) => file.startsWith('WorkSans'))).toEqual([]);
	expect(css).not.toContain('Work Sans');
	expect(css).not.toContain('fonts.googleapis');
});

test('no disabled rule in the stylesheet fades with opacity', () => {
	expect(css).not.toMatch(/:disabled[^{]*\{[^}]*opacity/);
});

test('no disabled rule in any component or screen fades with opacity', () => {
	const rules = sources('src').flatMap((path) =>
		[...readFileSync(path, 'utf8').matchAll(/([^{}]*disabled[^{}]*)\{([^{}]*)\}/g)].map(
			([, selector, body]) => ({ where: `${path}: ${selector.trim()}`, body })
		)
	);
	const offenders = rules.filter(({ body }) => /opacity/.test(body)).map(({ where }) => where);
	expect(offenders).toEqual([]);
});

test('every disabled control is sand, dashed and struck through', () => {
	for (const name of ['Button', 'Input', 'Select', 'Textarea', 'Chip']) {
		const style = readFileSync(`src/lib/components/${name}.svelte`, 'utf8').split('<style>')[1];
		const rule = style.match(/[^{}]*disabled[^{}]*\{[^}]*\}/)![0];
		expect(rule, name).toContain('var(--disabled-bg)');
		expect(rule, name).toContain('dashed');
		expect(rule, name).toContain('line-through');
	}
});

test('every disabled rule in a component or screen is sand, dashed and struck through', () => {
	const offenders = sources('src')
		.filter((path) => '.svelte' === extname(path) && !path.endsWith('IconButton.svelte'))
		.filter((path) => !path.endsWith('Switch.svelte') && !path.endsWith('ActionMenu.svelte'))
		.flatMap((path) => {
			const style = readFileSync(path, 'utf8').split('<style>')[1] ?? '';
			return [...style.matchAll(/([^{}]*)\{([^{}]*)\}/g)]
				.map(([, selector, body]) => ({ selector: selector.trim(), body }))
				.filter(({ selector }) =>
					/:disabled|aria-disabled|--disabled/.test(selector.replace(/:not\([^)]*\)/g, ''))
				)
				.filter(({ body }) => /color|background/.test(body))
				.filter(
					({ body }) =>
						!(
							body.includes('--disabled-bg') &&
							body.includes('dashed') &&
							body.includes('line-through')
						)
				)
				.map(({ selector }) => `${path}: ${selector}`);
		});
	expect(offenders).toEqual([]);
});

test('links are never yellow, the button face is 48px and the printed page is paper', () => {
	const linkRules = css.match(/[^{}]*\b(?:a|button\.link)\b[^{}]*\{[^}]*\}/g) ?? [];
	expect(linkRules.filter((rule) => rule.includes('--border-accent'))).toEqual([]);
	expect(css).toMatch(/\.button-face \{\s*min-height: var\(--tap-min\)/);
	expect(css).toMatch(/@media print \{\s*body \{\s*background: var\(--print-paper\)/);
	expect(
		sources('src').filter(
			(path) => /status-[\w-]+-fg/.test(readFileSync(path, 'utf8')) && path.includes('MoneyLines')
		)
	).toEqual([]);
});

// Token guard: outside the main stylesheet and the tests, a color comes from a semantic token.
// Exceptions, each with its reason: none yet.
const EXCEPTIONS: Record<string, string> = {};

function sources(directory: string): string[] {
	return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
		const path = join(directory, entry.name);
		if (entry.isDirectory()) {
			return sources(path);
		}
		const isSource = ['.svelte', '.css', '.ts'].includes(extname(path));
		const skipped = 'src/app.css' === path || path.endsWith('.test.ts');
		return isSource && !skipped ? [path] : [];
	});
}

const PALETTE_NAMES = [
	...Object.keys(PALETTE),
	...REMOVED.filter((name) => !name.startsWith('status-'))
];
const PALETTE_TOKEN = new RegExp(`--(?:${PALETTE_NAMES.join('|')})(?![\\w-])`, 'g');
const RAW_COLOR = /(['"`])#[0-9a-f]{3,8}\1|rgba?\(|hsla?\(|oklch\(|color-mix\(/gi;

test('no source file outside the main stylesheet uses a raw color or a palette token', () => {
	const offenders: string[] = [];
	for (const path of sources('src')) {
		if (path in EXCEPTIONS) {
			continue;
		}
		const text = readFileSync(path, 'utf8');
		const styled = '.svelte' === extname(path) ? styleParts(text) : text;
		const rawHex = (styled.match(/#[0-9a-f]{3,8}\b/gi) ?? []).filter((hexa) =>
			[3, 4, 6, 8].includes(hexa.length - 1)
		);
		const found = [
			...(text.match(PALETTE_TOKEN) ?? []),
			...(text.match(RAW_COLOR) ?? []),
			...rawHex
		];
		if (found.length > 0) {
			offenders.push(`${path}: ${[...new Set(found)].join(', ')}`);
		}
	}
	expect(sources('src').length).toBeGreaterThan(100);
	expect(offenders).toEqual([]);
});

// The `<style>` blocks and `style=""` attributes, where a bare `#abc` is a color and not an id.
function styleParts(svelte: string) {
	const blocks = svelte.match(/<style[\s\S]*?<\/style>/g) ?? [];
	const attributes = svelte.match(/style="[^"]*"/g) ?? [];
	return [...blocks, ...attributes].join('\n');
}

const read = (path: string) => readFileSync(path, 'utf8');

test('the menu sits on the espresso surface, on desktop and on phones', () => {
	for (const name of ['Sidebar', 'BottomNav', 'Drawer']) {
		expect(read(`src/lib/components/${name}.svelte`)).toContain(
			'background: var(--surface-sidebar)'
		);
	}
	expect(read('src/lib/components/BottomNav.svelte')).not.toContain('--surface-card');
});

test('popups, modals, sheets and drawers share the float shadow', () => {
	for (const name of ['Modal', 'Popup', 'BottomSheet', 'Drawer', 'HelpCallout']) {
		expect(read(`src/lib/components/${name}.svelte`)).toContain('box-shadow: var(--shadow-dialog)');
	}
});

test('a disabled menu row strikes its label and leaves its reason readable', () => {
	const menu = read('src/lib/components/ActionMenu.svelte');
	expect(menu).toMatch(/\.action-menu__text \{[^}]*display: inline-flex/);
	expect(menu).toMatch(/:disabled \.action-menu__label \{[^}]*text-decoration: line-through/);
	expect(menu).toMatch(/\.action-menu__reason \{[^}]*color: var\(--text-secondary\)/);
});

test('HelpCallout takes the info pair', () => {
	const style = read('src/lib/components/HelpCallout.svelte');
	expect(style).toContain('background: var(--message-info-bg)');
	expect(style).toContain('color: var(--message-info-fg)');
});

test('every table header on screen is on sand, and the printouts stay as they are', () => {
	const rules = sources('src')
		.filter((path) => '.svelte' === extname(path))
		.flatMap((path) =>
			[...read(path).matchAll(/\.(?:listing-)?table(?: :global\(th\)| th) \{[^}]*\}/g)].map(
				([rule]) => ({
					path,
					rule
				})
			)
		);
	const offenders = rules.filter(({ rule }) => !rule.includes('background: var(--surface-subtle)'));
	expect(rules.map(({ path }) => path)).toContain('src/lib/components/ListingTable.svelte');
	expect(rules).toHaveLength(7);
	expect(offenders).toEqual([]);
});

test('order numbers and totals are set in the sans with lining, tabular figures', () => {
	expect(css).toMatch(/\.figure \{[^}]*font: var\(--type-amount\);[^}]*lining-nums tabular-nums/);
	for (const path of [
		'src/routes/(app)/pedidos/+page.svelte',
		'src/routes/(app)/cotizaciones/+page.svelte',
		'src/routes/(app)/cuentas-de-cobro/+page.svelte'
	]) {
		expect(read(path)).toContain('class="figure"');
	}
	for (const name of ['MoneyRows', 'MoneyLines']) {
		const money = read(`src/lib/components/${name}.svelte`);
		expect(money).toMatch(/var\(--(font-sans|type-amount)\)/);
		expect(money).not.toContain('--font-serif');
	}
});

test('printouts are black on white in the serif and sans pair, with no palette ink', () => {
	const printouts = [
		'src/routes/(app)/pedidos/HalfLetterPrintout.svelte',
		'src/routes/(app)/pedidos/OrderPrintout.svelte',
		'src/lib/components/ReceivablePrintout.svelte',
		'src/routes/(app)/nomina/[id]/comprobante/+page@.svelte',
		'src/routes/(app)/caja/comprobante/+page@.svelte'
	];
	for (const path of printouts) {
		const source = read(path);
		expect(source, path).not.toMatch(/var\(--(text|border)-(body|secondary|strong|default)\)/);
		expect(source, path).toContain('var(--print-ink)');
	}
	for (const path of printouts
		.slice(0, 5)
		.filter((file) => !file.endsWith('OrderPrintout.svelte'))) {
		expect(read(path), path).toContain('var(--font-serif)');
	}
});
