import { expect, test, vi } from 'vitest';
import { createFormErrors, createMessageErrors, withBannerScroll } from './form-errors.svelte';

const CHECK = 'Revisa los campos marcados en rojo antes de guardar.';

function refused(errors: Record<string, string>, message = CHECK) {
	return { message, errors };
}

test('the refused field errors are read by path, and the banner shows while any is marked', () => {
	const errors = createFormErrors(() => refused({ event_date: 'Escoge la fecha del evento' }));
	expect(errors.of('event_date')).toBe('Escoge la fecha del evento');
	expect(errors.of('rental_days')).toBeUndefined();
	expect(errors.banner).toBe(CHECK);
});

test('no refusal, no errors and no banner', () => {
	const errors = createFormErrors(() => null);
	expect(errors.of('event_date')).toBeUndefined();
	expect(errors.banner).toBeUndefined();
});

test("clearing a field removes its error; the banner goes with the last marked field's", () => {
	const errors = createFormErrors(() => refused({ first: 'Escribe a', second: 'Escribe b' }));
	errors.clear('first');
	expect(errors.of('first')).toBeUndefined();
	expect(errors.of('second')).toBe('Escribe b');
	expect(errors.banner).toBe(CHECK);
	errors.clear('second');
	expect(errors.banner).toBeUndefined();
});

test('clearing by message clears the control showing it', () => {
	const errors = createFormErrors(() => refused({ first: 'Escribe a', second: 'Escribe b' }));
	errors.dismiss('Escribe a');
	expect(errors.of('first')).toBeUndefined();
	expect(errors.of('second')).toBe('Escribe b');
});

test('a refusal not tied to a field keeps its banner, whatever is edited', () => {
	const errors = createFormErrors(() => refused({}, 'Sin conexión'));
	errors.clear('anything');
	expect(errors.banner).toBe('Sin conexión');
});

function submission(type: 'failure' | 'success' | 'redirect', invalidField?: object) {
	const banner = { scrollIntoView: vi.fn() };
	const formElement = {
		querySelector: vi.fn((selector: string) =>
			'[data-form-banner]' === selector ? banner : (invalidField ?? null)
		)
	} as unknown as HTMLFormElement;
	const update = vi.fn(async () => {});
	const options = { formElement, result: { type }, update } as never;
	return { banner, formElement, update, options };
}

test('the submit helper scrolls the banner into view on a refusal, focusing nothing', async () => {
	const { banner, formElement, options } = submission('failure');
	const after = await withBannerScroll()({} as never);
	await (after as (options: never) => Promise<void>)(options);
	expect(formElement.querySelector).toHaveBeenCalledWith('[data-form-banner]');
	expect(banner.scrollIntoView).toHaveBeenCalledWith({ block: 'start', behavior: 'smooth' });
});

test('a refusal with a marked field scrolls to and focuses the first one, not the banner', async () => {
	const field = { scrollIntoView: vi.fn(), focus: vi.fn() };
	const { banner, formElement, options } = submission('failure', field);
	const after = await withBannerScroll()({} as never);
	await (after as (options: never) => Promise<void>)(options);
	expect(formElement.querySelector).toHaveBeenCalledWith(
		'[aria-invalid="true"], [data-invalid="true"]'
	);
	expect(field.scrollIntoView).toHaveBeenCalledWith({ block: 'center', behavior: 'smooth' });
	expect(field.focus).toHaveBeenCalledWith({ preventScroll: true });
	expect(banner.scrollIntoView).not.toHaveBeenCalled();
});

test('the submit helper updates once, runs the form callbacks, and stays still on success', async () => {
	const { banner, update, options } = submission('success');
	const before = vi.fn();
	const after = await withBannerScroll(() => {
		before();
		return async ({ update: run }) => {
			await run({ reset: false });
		};
	})({} as never);
	await (after as (options: never) => Promise<void>)(options);
	expect(before).toHaveBeenCalledOnce();
	expect(update).toHaveBeenCalledExactlyOnceWith({ reset: false });
	expect(banner.scrollIntoView).not.toHaveBeenCalled();
});

test('without its own callback the helper applies the result as the default does', async () => {
	const { update, options } = submission('success');
	const after = await withBannerScroll()({} as never);
	await (after as (options: never) => Promise<void>)(options);
	expect(update).toHaveBeenCalledOnce();
});

test('a form whose action returns one message marks its field and shows the banner', () => {
	const refusal = createMessageErrors('text', 'addNoteMessage', () => 'Escribe la nota');
	expect(refusal.errors.of('text')).toBe('Escribe la nota');
	expect(refusal.errors.banner).toBe(CHECK);
	refusal.errors.clear('text');
	expect(refusal.errors.banner).toBeUndefined();
});

test('no message, no refusal', () => {
	const refusal = createMessageErrors('text', 'addNoteMessage', () => undefined);
	expect(refusal.errors.of('text')).toBeUndefined();
	expect(refusal.errors.banner).toBeUndefined();
});

test('a refusal returned by the submit marks the field, a success clears it', async () => {
	const refusal = createMessageErrors('text', 'addNoteMessage', () => undefined);
	const failed = submission('failure');
	(failed.options as { result: unknown }).result = {
		type: 'failure',
		status: 400,
		data: { addNoteMessage: 'Escribe la nota' }
	};
	await ((await refusal.submit()({} as never)) as (options: never) => Promise<void>)(
		failed.options
	);
	expect(refusal.errors.of('text')).toBe('Escribe la nota');
	const saved = submission('success');
	await ((await refusal.submit()({} as never)) as (options: never) => Promise<void>)(saved.options);
	expect(refusal.errors.of('text')).toBeUndefined();
});

test('resetting the form forgets the last refusal', () => {
	const refusal = createMessageErrors('text', 'addNoteMessage', () => 'Escribe la nota');
	refusal.reset();
	expect(refusal.errors.of('text')).toBeUndefined();
});

test('a message with no field is the banner alone, kept until the next save', () => {
	const refusal = createMessageErrors(
		null,
		'advanceMessage',
		() => 'El pedido ya cambió de estado'
	);
	refusal.errors.clear('notes');
	expect(refusal.errors.banner).toBe('El pedido ya cambió de estado');
});
