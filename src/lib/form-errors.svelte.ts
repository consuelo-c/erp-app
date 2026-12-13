import { getContext, setContext, tick } from 'svelte';
import type { SubmitFunction } from '@sveltejs/kit';
import { CHECK_FIELDS } from './check-fields';

type Refused = { message?: string; errors?: Record<string, string> } | null | undefined;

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

function refusalOf(field: string | null, message: unknown): Refused {
	if ('string' !== typeof message) {
		return null;
	}
	return null === field
		? { message, errors: {} }
		: { message: CHECK_FIELDS, errors: { [field]: message } };
}

/**
 * For a form whose action refuses with one message (`fail(400, { [key]: message })`), for one field,
 * or with none (`field` null): the message is then the banner alone.
 * Kept locally, so the same message refused again after an edit marks the field again.
 */
export function createMessageErrors(
	field: string | null,
	key: string,
	initial: () => string | undefined
) {
	let refused = $state<Refused>(undefined);
	const errors = createFormErrors(() =>
		undefined === refused ? refusalOf(field, initial()) : refused
	);

	return {
		errors,
		/** The form opens clean, whatever its last refusal was. */
		reopen() {
			refused = null;
		},
		submit(callback?: SubmitFunction): SubmitFunction {
			return withBannerScroll(async (input) => {
				const after = await callback?.(input);
				return async (options) => {
					const { result } = options;
					refused = 'failure' === result.type ? refusalOf(field, result.data?.[key]) : null;
					await (after ? after(options) : options.update());
				};
			});
		}
	};
}
