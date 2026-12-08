export type ControlDescription = { tagName: string; type: string; disabled: boolean };

const NOT_TYPED_INPUT_TYPES = ['submit', 'reset', 'button', 'image', 'file', 'hidden'];
const CHOICE_INPUT_TYPES = ['radio', 'checkbox'];

export function isEnterControl(control: ControlDescription): boolean {
	if (control.disabled) {
		return false;
	}
	if ('select' === control.tagName) {
		return true;
	}
	return 'input' === control.tagName && !NOT_TYPED_INPUT_TYPES.includes(control.type);
}

export function isFieldTarget(control: ControlDescription): boolean {
	return isEnterControl(control) && !CHOICE_INPUT_TYPES.includes(control.type);
}

export function isSubmitControl(control: ControlDescription): boolean {
	const isButton = 'button' === control.tagName || 'input' === control.tagName;
	return isButton && 'submit' === control.type && !control.disabled;
}

export function nextAfter<T>(
	items: readonly T[],
	current: T,
	qualifies: (item: T) => boolean
): T | undefined {
	const index = items.indexOf(current);
	return items.slice(index + 1).find(qualifies);
}

function describe(element: {
	tagName: string;
	type?: string;
	disabled?: boolean;
}): ControlDescription {
	return {
		tagName: element.tagName.toLowerCase(),
		type: element.type ?? '',
		disabled: element.disabled ?? false
	};
}

type FormControl = HTMLInputElement | HTMLSelectElement;

function enterControlOf(event: KeyboardEvent): FormControl | null {
	if ('Enter' !== event.key || event.isComposing || event.defaultPrevented) {
		return null;
	}
	const target = event.target;
	const isFormControl = target instanceof HTMLInputElement || target instanceof HTMLSelectElement;
	if (!isFormControl || null === target.form || !isEnterControl(describe(target))) {
		return null;
	}
	return target;
}

function focusAfter(control: FormControl): void {
	const controls = Array.from(control.form?.elements ?? []);
	const next =
		nextAfter<Element>(controls, control as Element, (item) => isFieldTarget(describe(item))) ??
		controls.find((item) => isSubmitControl(describe(item)));
	(next as HTMLElement | undefined)?.focus();
}

export function moveOnEnter(event: KeyboardEvent): void {
	const control = enterControlOf(event);
	if (null === control) {
		return;
	}
	event.preventDefault();
	focusAfter(control);
}
