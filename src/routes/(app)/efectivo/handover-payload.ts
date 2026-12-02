/** An entrega form's fields as `recordHandover` reads them: every ticked deposit, not just the first. */
export function readHandoverPayload(formData: FormData): Record<string, unknown> {
	return { ...Object.fromEntries(formData), deposits: formData.getAll('deposits') };
}
