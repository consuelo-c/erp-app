import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

test("the offline shells are Despachos and Alistar, at Alistar's new address", () => {
	const source = readFileSync(new URL('./index.ts', import.meta.url), 'utf8');
	expect(source).toMatch(/BROWSER_SHELLS = \['\/despachos', '\/alistar'\]/);
	expect(source).not.toContain('/reportes/alistar');
});
