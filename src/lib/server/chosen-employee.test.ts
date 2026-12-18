import type { Cookies } from '@sveltejs/kit';
import { expect, test } from 'vitest';
import { rememberEmployee } from './chosen-employee';

function fakeCookies(): Cookies {
	const jar = new Map<string, string>();
	return {
		get: (name: string) => jar.get(name),
		set: (name: string, value: string) => jar.set(name, value)
	} as unknown as Cookies;
}

test('the employee chosen in the path is remembered for the next screen that names none', () => {
	const cookies = fakeCookies();
	expect(rememberEmployee(null, cookies)).toBeNull();
	expect(rememberEmployee('7', cookies)).toBe('7');
	expect(rememberEmployee(null, cookies)).toBe('7');
	expect(rememberEmployee('3', cookies)).toBe('3');
	expect(rememberEmployee(null, cookies)).toBe('3');
});
