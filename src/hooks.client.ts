import type { HandleClientError } from '@sveltejs/kit/hooks';
import { UNEXPECTED_ERROR_MESSAGE } from '#lib/unexpected-error.ts';

export const handleError: HandleClientError = ({ kind }) => {
	if ('unknown' === kind) {
		return { message: UNEXPECTED_ERROR_MESSAGE };
	}
};
