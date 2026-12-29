import { existsSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

const manifest = JSON.parse(readFileSync('static/manifest.json', 'utf8'));

test('manifest declares name and theme color', () => {
	expect(manifest.name).toBe('Banquetes Consuelo C');
	expect(manifest.theme_color).toBe('#2E2620');
	expect(manifest.background_color).toBe('#2E2620');
});

test('the theme-color meta tag matches the manifest', () => {
	const html = readFileSync('src/app.html', 'utf8');
	expect(html).toContain('<meta name="theme-color" content="#2E2620" />');
});

test('the maskable icon is a white C on ink-deep', () => {
	const icon = readFileSync('static/icon-maskable.svg', 'utf8');
	expect(icon).toContain('<rect width="512" height="512" fill="#2E2620"/>');
	expect(icon).toContain('fill="#FFFFFF"');
	expect(existsSync('static/apple-touch-icon.png')).toBe(true);
});

test('each manifest icon is declared once as any and once as maskable, and exists in static/', () => {
	for (const path of ['/icon-192.png', '/icon-512.png']) {
		const purposes = manifest.icons
			.filter((icon: { src: string }) => path === icon.src)
			.map((icon: { purpose: string }) => icon.purpose);
		expect(purposes.sort()).toEqual(['any', 'maskable']);
		expect(existsSync(`static${path}`)).toBe(true);
	}
	expect(manifest.icons).toHaveLength(4);
});

test('logo inherits its color instead of hard-coding black', () => {
	const logo = readFileSync('static/banquetes-consuelo-c-logo.svg', 'utf8');
	expect(logo).not.toContain('fill="black"');
	expect(logo).toContain('fill="currentColor"');
});
