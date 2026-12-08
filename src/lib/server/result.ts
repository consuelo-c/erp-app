import type { z } from 'zod';

export type Refusal = { ok: false; message: string; errors: Record<string, string> };

export type SaveResult<Saved extends object = object> = ({ ok: true } & Saved) | Refusal;

export const CHECK_FIELDS = 'Revisa los campos marcados en rojo antes de guardar.';

export function refusal(field: string, message: string): Refusal {
	return fieldsRefusal({ [field]: message });
}

export function fieldsRefusal(errors: Record<string, string>): Refusal {
	return { ok: false, message: CHECK_FIELDS, errors };
}

export function messageRefusal(message: string, field?: string): Refusal {
	return { ok: false, message, errors: undefined === field ? {} : { [field]: message } };
}

export function invalid(zodError: z.ZodError): Refusal {
	return fieldsRefusal(
		Object.fromEntries(zodError.issues.map((issue) => [issue.path.join('.'), issue.message]))
	);
}
