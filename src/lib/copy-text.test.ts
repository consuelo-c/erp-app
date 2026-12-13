import { expect, test, vi } from 'vitest';
import { copyText } from './copy-text';

test('copies with the Clipboard API when it exists', async () => {
	const writeText = vi.fn().mockResolvedValue(undefined);
	const select = vi.fn();
	await copyText('@consuelo', { clipboard: { writeText }, select });
	expect(writeText).toHaveBeenCalledWith('@consuelo');
	expect(select).not.toHaveBeenCalled();
});

test('falls back to select-and-copy when the Clipboard API is missing', async () => {
	const select = vi.fn().mockReturnValue(true);
	await copyText('@consuelo', { select });
	expect(select).toHaveBeenCalledWith('@consuelo');
});

test('falls back when the Clipboard API rejects, and throws when the fallback fails', async () => {
	const writeText = vi.fn().mockRejectedValue(new Error('denied'));
	const select = vi.fn().mockReturnValue(false);
	await expect(copyText('@consuelo', { clipboard: { writeText }, select })).rejects.toThrow();
	expect(select).toHaveBeenCalledWith('@consuelo');
});
