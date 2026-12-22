import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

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

function normalizeCssValue(value) {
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

function resolveVariableReferences(value) {
	return value.replace(/var\((--[\w-]+)\)/g, (_, name) =>
		resolveVariableReferences(properties[name] ?? `var(${name})`)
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
	expectations.push([
		`typography.${role}`,
		`--type-${role}`,
		`${fontWeight} ${fontSize}/${lineHeight} ${design.typography[role].fontFamily}`
	]);
}
expectations.push(['Float', '--shadow-dialog', '0 8px 24px rgba(51, 51, 51, 0.16)']);

test.each(expectations)('DESIGN.md %s matches %s in app.css', (token, property, expected) => {
	const actual = properties[property];
	expect(
		actual,
		`${property} is missing from app.css (DESIGN.md ${token}: ${expected})`
	).toBeDefined();
	const code = normalizeCssValue(resolveVariableReferences(actual));
	expect(code, `DESIGN.md ${token} is ${expected} but app.css ${property} is ${actual}`).toBe(
		normalizeCssValue(expected)
	);
});
