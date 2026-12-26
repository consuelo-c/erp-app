import { getContext, setContext, tick } from 'svelte';
import type { SubmitFunction } from '$app/forms';
import { CHECK_FIELDS } from './check-fields';

export type Refused = { message?: string; errors?: Record<string, string> } | null | undefined;

export function createFormErrors(read: () => Refused) {
	let errors = $derived<Record<string, string>>({ ...read()?.errors });
	const isFieldless = $derived(0 === Object.keys(read()?.errors ?? {}).length);

	function withoutErrors(isRemoved: (path: string, message: string) => boolean) {
		errors = Object.fromEntries(
			Object.entries(errors).filter(([path, message]) => !isRemoved(path, message))
		);
	}

	function clear(path: string) {
		if (path in errors) {
			withoutErrors((each) => each === path);
		}
	}

	return {
		of: (path: string): string | undefined => errors[path],
		clear,
		dismiss(message: string) {
			withoutErrors((_, each) => each === message);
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

export function provideFormErrors(errors: FormErrors) {
	setContext(FORM_ERRORS, errors);
}

export function useErrorClearing(): (message: unknown) => void {
	const errors = getContext<FormErrors | undefined>(FORM_ERRORS);
	return (message) => {
		if ('string' === typeof message) {
			errors?.dismiss(message);
		}
	};
}

export function clearOnEdit(message: () => unknown): () => void {
	const clear = useErrorClearing();
	return () => clear(message());
}

const FIELD_IN_ERROR = '[aria-invalid="true"], [data-invalid="true"]';

export function withBannerScroll(callback?: SubmitFunction): SubmitFunction {
	return async (input) => {
		const after = await callback?.(input);
		return async (options) => {
			await (after ? after(options) : options.update());
			if ('failure' !== options.result.type) {
				return;
			}
			await tick();
			const field = options.formElement.querySelector<HTMLElement>(FIELD_IN_ERROR);
			if (field) {
				field.scrollIntoView({ block: 'center', behavior: 'smooth' });
				field.focus({ preventScroll: true });
				return;
			}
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
		reset() {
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
