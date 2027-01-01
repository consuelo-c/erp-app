import { z } from 'zod';
import { contactLabelsSchema } from './contact-labels';
import { normalizePhone } from '#lib/phone.ts';
import {
	BREB_KEY_MAX_LENGTH,
	IMAGE_MAX_BYTES,
	type SettingKey,
	HELP_MAX_LENGTH,
	TERMS_MAX_LENGTH
} from '#lib/settings.ts';

const POSITIVE_INTEGER_MESSAGE = 'Escribe un número entero mayor que cero';
const VALIDITY_DAYS_MESSAGE = 'Escribe un número entero de 1 a 365';
const FREEZE_DAY_MESSAGE = 'Escribe un número entero de 1 a 28';

const IMAGE_PATTERN = /^data:image\/(?:png|svg\+xml);base64,([A-Za-z0-9+/]*={0,2})$/;

const textSchema = z.string().trim().min(1, 'Escribe un valor');
const positiveIntegerSchema = z.coerce
	.number(POSITIVE_INTEGER_MESSAGE)
	.int(POSITIVE_INTEGER_MESSAGE)
	.positive(POSITIVE_INTEGER_MESSAGE);
const clockTimeSchema = z.iso.time({ precision: -1 });
const dateWithLabelSchema = z.object({ date: z.iso.date(), label: textSchema });

export const holidaysSchema = z
	.array(dateWithLabelSchema)
	.refine(
		(holidays) => holidays.every((holiday, i) => 0 === i || holiday.date > holidays[i - 1].date),
		'Holidays must be sorted by date with no duplicates'
	);

export const vacationSeasonsSchema = z
	.array(z.object({ from: z.iso.date(), to: z.iso.date() }))
	.refine(
		(seasons) =>
			seasons.every(
				(season, i) => season.from <= season.to && (0 === i || season.from > seasons[i - 1].to)
			),
		'Vacation seasons must be sorted by start, each ending after it starts, with no overlap'
	);

const jsonTextSchema = z.string().transform((value, context) => {
	try {
		return JSON.parse(value) as unknown;
	} catch {
		context.addIssue({ code: 'custom', message: 'Invalid JSON' });
		return z.NEVER;
	}
});

function decodedBytes(base64: string): number {
	const padding = base64.length - base64.replace(/=+$/, '').length;
	return (base64.length * 3) / 4 - padding;
}

function imageSchema(subject: string) {
	return z
		.string()
		.trim()
		.refine(
			(value) => '' === value || IMAGE_PATTERN.test(value),
			`${subject} debe ser una imagen PNG o SVG`
		)
		.refine(
			(value) =>
				'' === value || decodedBytes(value.slice(value.indexOf(',') + 1)) <= IMAGE_MAX_BYTES,
			`${subject} no puede pesar más de 200 KB`
		);
}

export const SETTING_SCHEMAS = {
	COMPANY_NAME: textSchema,
	COMPANY_ADDRESS: textSchema,
	COMPANY_PHONE: textSchema,
	COMPANY_WHATSAPP: z
		.string()
		.trim()
		.transform((typed, context) => {
			const phone = normalizePhone(typed);
			if (null === phone) {
				context.addIssue({ code: 'custom', message: 'Escribe un número válido' });
				return z.NEVER;
			}
			return phone;
		}),
	QUOTES_VALIDITY_DAYS: z.coerce
		.number(VALIDITY_DAYS_MESSAGE)
		.int(VALIDITY_DAYS_MESSAGE)
		.min(1, VALIDITY_DAYS_MESSAGE)
		.max(365, VALIDITY_DAYS_MESSAGE),
	RECEIVABLES_FREEZE_DAY: z.coerce
		.number(FREEZE_DAY_MESSAGE)
		.int(FREEZE_DAY_MESSAGE)
		.min(1, FREEZE_DAY_MESSAGE)
		.max(28, FREEZE_DAY_MESSAGE),
	PAYROLL_MINIMUM_WAGE: positiveIntegerSchema,
	PAYROLL_TRANSPORT_ALLOWANCE: positiveIntegerSchema,
	PAYROLL_DAYS_PER_MONTH: positiveIntegerSchema,
	PAYROLL_HOURS_PER_MONTH: positiveIntegerSchema,
	PAYROLL_ORDINARY_HOURS_PER_DAY: positiveIntegerSchema,
	PAYROLL_NIGHT_START: clockTimeSchema,
	PAYROLL_NIGHT_END: clockTimeSchema,
	PAYROLL_OVERTIME_DAY_FACTOR: positiveIntegerSchema,
	PAYROLL_OVERTIME_NIGHT_FACTOR: positiveIntegerSchema,
	PAYROLL_HOLIDAY_SURCHARGE_FACTOR: positiveIntegerSchema,
	PAYROLL_HOLIDAY_NIGHT_SURCHARGE_FACTOR: positiveIntegerSchema,
	PAYROLL_HOLIDAY_OVERTIME_DAY_FACTOR: positiveIntegerSchema,
	PAYROLL_HOLIDAY_OVERTIME_NIGHT_FACTOR: positiveIntegerSchema,
	PAYROLL_NIGHT_SURCHARGE_FACTOR: positiveIntegerSchema,
	PAYROLL_PENSION_RATE: positiveIntegerSchema,
	PAYROLL_HEALTH_RATE: positiveIntegerSchema,
	PAYROLL_HOLIDAYS: jsonTextSchema.pipe(holidaysSchema),
	ORDERS_VACATION_SEASONS: jsonTextSchema.pipe(vacationSeasonsSchema),
	CONTACTS_LABELS: jsonTextSchema.pipe(contactLabelsSchema),
	HELP_FAQ: z
		.string()
		.trim()
		.min(1, 'Escribe el texto de la ayuda')
		.max(HELP_MAX_LENGTH, 'La ayuda no puede pasar de 50.000 caracteres'),
	BREB_QR: imageSchema('El QR'),
	RECEIVABLES_SIGNATURE: imageSchema('La firma'),
	BREB_KEY: z.string().trim().max(BREB_KEY_MAX_LENGTH, 'La llave no puede pasar de 50 caracteres'),
	CASH_NEXT_INFLOW_RECEIPT: positiveIntegerSchema,
	CASH_NEXT_OUTFLOW_RECEIPT: positiveIntegerSchema,
	TERMS_CONDITIONS: z
		.string()
		.trim()
		.max(TERMS_MAX_LENGTH, 'Los términos no pueden pasar de 10.000 caracteres')
} as const satisfies Record<SettingKey, z.ZodType>;
