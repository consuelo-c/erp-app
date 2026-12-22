import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

// DESIGN.md frontmatter: nested `key: value` lines indented by two spaces.
function parseFrontmatter(text) {
	const root = {};
	const stack = [{ indent: -1, node: root }];
	for (const line of text.match(/^---\n([\s\S]*?)\n---/)[1].split('\n')) {
		const [, spaces, rawKey, rawValue] = line.match(/^( *)([^:]+):\s*(.*)$/);
		while (stack.at(-1).indent >= spaces.length) {
			stack.pop();
		}
		const key = rawKey.replace(/^'|'$/g, '');
		const parent = stack.at(-1).node;
		if ('' === rawValue) {
			parent[key] = {};
			stack.push({ indent: spaces.length, node: parent[key] });
		} else {
			parent[key] = rawValue.replace(/^'|'$/g, '');
		}
	}
	return root;
}

function parseRoot(css) {
	const properties = {};
	for (const [, name, value] of css
		.match(/:root\s*{([\s\S]*?)\n}/)[1]
		.matchAll(/(--[\w-]+):\s*([^;]+);/g)) {
		properties[name] = value.trim();
	}
	return properties;
}

// Case, #333 vs #333333, and spacing inside rgb()/rgba() don't matter.
function normalize(value) {
	let result = String(value).trim().toLowerCase().replace(/['"]/g, '').replace(/\s+/g, ' ');
	result = result.replace(/#([0-9a-f])([0-9a-f])([0-9a-f])\b/g, '#$1$1$2$2$3$3');
	result = result.replace(/rgba?\(([^)]*)\)/g, (_, inside) => {
		const parts = inside.split(/[\s,/]+/).filter(Boolean);
		const [red, green, blue, alpha] = parts;
		const scale = alpha?.endsWith('%') ? 100 : 1;
		const opacity = alpha === undefined ? 1 : parseFloat(alpha) / scale;
		return `rgba(${red},${green},${blue},${opacity})`;
	});
	return result;
}

const design = parseFrontmatter(read('../DESIGN.md'));
const properties = parseRoot(read('../src/app.css'));

const colorProperty = { 'brand-yellow-hover': '--action-primary-bg-hover' };
const spacingProperty = (name) => (/^\d+$/.test(name) ? `--space-${name}` : `--${name}`);

// Resolves `var(--x)` references so an alias compares by its final value.
function resolve(value) {
	return value.replace(/var\((--[\w-]+)\)/g, (_, name) =>
		resolve(properties[name] ?? `var(${name})`)
	);
}

const expectations = [];
for (const [name, value] of Object.entries(design.colors)) {
	expectations.push([`colors.${name}`, colorProperty[name] ?? `--${name}`, value]);
}
for (const [name, value] of Object.entries(design.rounded)) {
	expectations.push([`rounded.${name}`, `--radius-${name}`, value]);
}
for (const [name, value] of Object.entries(design.spacing)) {
	expectations.push([`spacing.${name}`, spacingProperty(name), value]);
}
for (const [role, { fontSize, fontWeight, lineHeight }] of Object.entries(design.typography)) {
	// `--type-<role>` is the shorthand `weight size/line-height family`.
	expectations.push([
		`typography.${role}`,
		`--type-${role}`,
		`${fontWeight} ${fontSize}/${lineHeight} ${design.typography[role].fontFamily}`
	]);
}
// Float, from DESIGN.md's Elevation prose.
expectations.push(['Float', '--shadow-dialog', '0 8px 24px rgba(51, 51, 51, 0.16)']);

test.each(expectations)('DESIGN.md %s matches %s in app.css', (token, property, expected) => {
	const actual = properties[property];
	expect(
		actual,
		`${property} is missing from app.css (DESIGN.md ${token}: ${expected})`
	).toBeDefined();
	const code = normalize(resolve(actual));
	expect(code, `DESIGN.md ${token} is ${expected} but app.css ${property} is ${actual}`).toBe(
		normalize(expected)
	);
});
