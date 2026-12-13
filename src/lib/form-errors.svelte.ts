import { getContext, setContext, tick } from 'svelte';
import type { SubmitFunction } from '@sveltejs/kit';

type Refused = { message: string; errors: Record<string, string> } | null | undefined;

/**
 * A form's refused field errors, kept locally so a field's first edit clears its own.
 * `read` is the form's `form` prop: a new refusal replaces whatever was cleared.
 */
export function createFormErrors(read: () => Refused) {
	let errors = $derived<Record<string, string>>({ ...read()?.errors });
	const isFieldless = $derived(0 === Object.keys(read()?.errors ?? {}).length);

	function clear(path: string) {
		if (path in errors) {
			errors = Object.fromEntries(Object.entries(errors).filter(([each]) => each !== path));
		}
	}

	return {
		of: (path: string): string | undefined => errors[path],
		clear,
		dismiss(message: string) {
			errors = Object.fromEntries(Object.entries(errors).filter(([, each]) => each !== message));
		},
		get banner(): string | undefined {
			const message = read()?.message;
			const isMarked = 0 < Object.keys(errors).length;
			return message && (isFieldless || isMarked) ? message : undefined;
		}
	};
}

export type FormErrors = ReturnType<typeof createFormErrors>;

const FORM_ERRORS = Symbol('form-errors');

/** A form shares its errors with the controls inside it: their first edit clears their error. */
export function provideFormErrors(errors: FormErrors) {
	setContext(FORM_ERRORS, errors);
}

/** For controls that show a message: `clear(message)` removes it, outside a form too (a no-op). */
export function useErrorClearing(): (message: unknown) => void {
	const errors = getContext<FormErrors | undefined>(FORM_ERRORS);
	return (message) => {
		if ('string' === typeof message) {
			errors?.dismiss(message);
		}
	};
}

/** For a control with a message: the handler to run on its `input` and `change`. */
export function clearOnEdit(message: () => unknown): () => void {
	const clear = useErrorClearing();
	return () => clear(message());
}

/**
 * Wraps a form's `use:enhance` callback: on a refusal, scrolls its banner into view
 * inside the nearest scrolling container (page, sheet or modal), focusing nothing.
 */
export function withBannerScroll(callback?: SubmitFunction): SubmitFunction {
	return async (input) => {
		const after = await callback?.(input);
		return async (options) => {
			await (after ? after(options) : options.update());
			if ('failure' !== options.result.type) {
				return;
			}
			await tick();
			options.formElement
				.querySelector('[data-form-banner]')
				?.scrollIntoView({ block: 'start', behavior: 'smooth' });
		};
	};
}
