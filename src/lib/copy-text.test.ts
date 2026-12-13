import { expect, test, vi } from 'vitest';
import { copyText } from './copy-text';

test('copies with the Clipboard API when it exists', async () => {
	const writeText = vi.fn().mockResolvedValue(undefined);
	const select = vi.fn();
	expect(await copyText('@consuelo', { clipboard: { writeText }, select })).toBe(true);
	expect(writeText).toHaveBeenCalledWith('@consuelo');
	expect(select).not.toHaveBeenCalled();
});

test('falls back to select-and-copy when the Clipboard API is missing', async () => {
	const select = vi.fn().mockReturnValue(true);
	expect(await copyText('@consuelo', { select })).toBe(true);
	expect(select).toHaveBeenCalledWith('@consuelo');
});

test('falls back when the Clipboard API rejects, and reports a failed fallback', async () => {
	const writeText = vi.fn().mockRejectedValue(new Error('denied'));
	const select = vi.fn().mockReturnValue(false);
	expect(await copyText('@consuelo', { clipboard: { writeText }, select })).toBe(false);
	expect(select).toHaveBeenCalledWith('@consuelo');
});
