import { z } from 'zod';
import { contactLabelsSchema } from './contact-labels';
import { normalizePhone } from './phone';

export type SettingModule = 'COMPANY' | 'CONTACTS' | 'HELP' | 'PAYROLL' | 'QUOTES' | 'TERMS';

type SettingDefinition = {
	module: SettingModule;
	label: string;
	unit: string | null;
	// An example in the stored format, shown in the empty field so it says what goes there.
	placeholder?: string;
	// Under the field, when the label and unit don't say enough.
	hint?: string;
	// Parses the stored `settings.value` TEXT into the key's real type.
	schema: z.ZodType;
};

// The messages reach the settings screen, next to the field.
const POSITIVE_INTEGER_MESSAGE = 'Escribe un número entero mayor que cero';
const VALIDITY_DAYS_MESSAGE = 'Escribe un número entero de 1 a 365';

/** The help's limit, which its editor counts against. */
export const HELP_MAX_LENGTH = 50_000;

/** The terms' limit, which their editor counts against. */
export const TERMS_MAX_LENGTH = 10_000;

const textSchema = z.string().trim().min(1, 'Escribe un valor');
const positiveIntegerSchema = z.coerce
	.number(POSITIVE_INTEGER_MESSAGE)
	.int(POSITIVE_INTEGER_MESSAGE)
	.positive(POSITIVE_INTEGER_MESSAGE);
const clockTimeSchema = z.iso.time({ precision: -1 });
const dateWithLabelSchema = z.object({ date: z.iso.date(), label: textSchema });

// Strictly ascending dates rule out both duplicates and entries out of order.
export const holidaysSchema = z
	.array(dateWithLabelSchema)
	.refine(
		(holidays) => holidays.every((holiday, i) => 0 === i || holiday.date > holidays[i - 1].date),
		'Holidays must be sorted by date with no duplicates'
	);

const jsonTextSchema = z.string().transform((value, context) => {
	try {
		return JSON.parse(value) as unknown;
	} catch {
		context.addIssue({ code: 'custom', message: 'Invalid JSON' });
		return z.NEVER;
	}
});

export const SETTINGS = {
	COMPANY_NAME: {
		module: 'COMPANY',
		label: 'Nombre de la empresa',
		unit: null,
		placeholder: 'Banquetes Consuelo C',
		schema: textSchema
	},
	COMPANY_ADDRESS: {
		module: 'COMPANY',
		label: 'Dirección',
		unit: null,
		placeholder: 'Calle 38a #79-18, Medellín',
		schema: textSchema
	},
	COMPANY_PHONE: {
		module: 'COMPANY',
		label: 'Teléfono',
		unit: null,
		placeholder: '604 411 44 29',
		schema: textSchema
	},
	// What `wa.me` takes, so stored normalized; required: every printout and public page shows it.
	COMPANY_WHATSAPP: {
		module: 'COMPANY',
		label: 'WhatsApp',
		unit: null,
		placeholder: '573105550142',
		schema: z
			.string()
			.trim()
			.transform((typed, context) => {
				const phone = normalizePhone(typed);
				if (null === phone) {
					context.addIssue({ code: 'custom', message: 'Escribe un número válido' });
					return z.NEVER;
				}
				return phone;
			})
	},
	// Only a new quote's default: changing it moves no existing quote's «Válida hasta».
	QUOTES_VALIDITY_DAYS: {
		module: 'QUOTES',
		label: 'Vigencia de las cotizaciones',
		unit: 'días',
		placeholder: '30',
		hint: 'De 1 a 365. «Válida hasta» de una cotización nueva empieza en hoy más estos días.',
		schema: z.coerce
			.number(VALIDITY_DAYS_MESSAGE)
			.int(VALIDITY_DAYS_MESSAGE)
			.min(1, VALIDITY_DAYS_MESSAGE)
			.max(365, VALIDITY_DAYS_MESSAGE)
	},
	PAYROLL_MINIMUM_WAGE: {
		module: 'PAYROLL',
		label: 'Salario mínimo mensual',
		unit: 'pesos',
		placeholder: '1750905',
		schema: positiveIntegerSchema
	},
	PAYROLL_TRANSPORT_ALLOWANCE: {
		module: 'PAYROLL',
		label: 'Auxilio de transporte mensual',
		unit: 'pesos',
		placeholder: '249095',
		schema: positiveIntegerSchema
	},
	PAYROLL_DAYS_PER_MONTH: {
		module: 'PAYROLL',
		label: 'Días por mes',
		unit: 'días',
		placeholder: '30',
		schema: positiveIntegerSchema
	},
	PAYROLL_HOURS_PER_MONTH: {
		module: 'PAYROLL',
		label: 'Horas por mes',
		unit: 'horas',
		placeholder: '210',
		schema: positiveIntegerSchema
	},
	PAYROLL_ORDINARY_HOURS_PER_DAY: {
		module: 'PAYROLL',
		label: 'Horas ordinarias por día',
		unit: 'horas',
		placeholder: '7',
		schema: positiveIntegerSchema
	},
	PAYROLL_NIGHT_START: {
		module: 'PAYROLL',
		label: 'Inicio de jornada nocturna',
		unit: 'hora',
		placeholder: '19:00',
		schema: clockTimeSchema
	},
	PAYROLL_NIGHT_END: {
		module: 'PAYROLL',
		label: 'Fin de jornada nocturna',
		unit: 'hora',
		placeholder: '06:00',
		schema: clockTimeSchema
	},
	// Factors and rates are whole hundredths: 125 means 1.25, 4 means 0.04.
	PAYROLL_OVERTIME_DAY_FACTOR: {
		module: 'PAYROLL',
		label: 'Hora extra diurna',
		unit: '%',
		placeholder: '125',
		schema: positiveIntegerSchema
	},
	PAYROLL_OVERTIME_NIGHT_FACTOR: {
		module: 'PAYROLL',
		label: 'Hora extra nocturna',
		unit: '%',
		placeholder: '175',
		schema: positiveIntegerSchema
	},
	PAYROLL_HOLIDAY_SURCHARGE_FACTOR: {
		module: 'PAYROLL',
		label: 'Recargo dominical o festivo',
		unit: '%',
		placeholder: '190',
		schema: positiveIntegerSchema
	},
	PAYROLL_HOLIDAY_NIGHT_SURCHARGE_FACTOR: {
		module: 'PAYROLL',
		label: 'Recargo nocturno dominical o festivo',
		unit: '%',
		placeholder: '225',
		schema: positiveIntegerSchema
	},
	PAYROLL_HOLIDAY_OVERTIME_DAY_FACTOR: {
		module: 'PAYROLL',
		label: 'Hora extra diurna dominical o festiva',
		unit: '%',
		placeholder: '215',
		schema: positiveIntegerSchema
	},
	PAYROLL_HOLIDAY_OVERTIME_NIGHT_FACTOR: {
		module: 'PAYROLL',
		label: 'Hora extra nocturna dominical o festiva',
		unit: '%',
		placeholder: '265',
		schema: positiveIntegerSchema
	},
	PAYROLL_NIGHT_SURCHARGE_FACTOR: {
		module: 'PAYROLL',
		label: 'Recargo nocturno',
		unit: '%',
		placeholder: '35',
		schema: positiveIntegerSchema
	},
	PAYROLL_PENSION_RATE: {
		module: 'PAYROLL',
		label: 'Aporte a pensión del empleado',
		unit: '%',
		placeholder: '4',
		schema: positiveIntegerSchema
	},
	PAYROLL_HEALTH_RATE: {
		module: 'PAYROLL',
		label: 'Aporte a salud del empleado',
		unit: '%',
		placeholder: '4',
		schema: positiveIntegerSchema
	},
	PAYROLL_HOLIDAYS: {
		module: 'PAYROLL',
		label: 'Festivos',
		unit: null,
		schema: jsonTextSchema.pipe(holidaysSchema)
	},
	// The contacts' etiquetas, `{ key, name }` sorted by name; its own editor, Configuración › Etiquetas.
	CONTACTS_LABELS: {
		module: 'CONTACTS',
		label: 'Etiquetas',
		unit: null,
		schema: jsonTextSchema.pipe(contactLabelsSchema)
	},
	// One Markdown text, each `##` a question; its own editor, like PAYROLL_HOLIDAYS.
	HELP_FAQ: {
		module: 'HELP',
		label: 'Ayuda',
		unit: null,
		schema: z
			.string()
			.trim()
			.min(1, 'Escribe el texto de la ayuda')
			.max(HELP_MAX_LENGTH, 'La ayuda no puede pasar de 50.000 caracteres')
	},
	// The client's page shows it as plain Markdown, `##` a heading, no accordion; empty hides it.
	TERMS_CONDITIONS: {
		module: 'TERMS',
		label: 'Términos y condiciones',
		unit: null,
		schema: z
			.string()
			.trim()
			.max(TERMS_MAX_LENGTH, 'Los términos no pueden pasar de 10.000 caracteres')
	}
} as const satisfies Record<string, SettingDefinition>;

export type SettingKey = keyof typeof SETTINGS;

/** How the settings screen takes a key's value: a clock time, a whole number, or text. */
export function getSettingInput(key: SettingKey): 'clock' | 'number' | 'text' {
	const { unit } = SETTINGS[key];
	if ('hora' === unit) {
		return 'clock';
	}
	return null === unit ? 'text' : 'number';
}

/** The note under a key's field, if it has one. */
export function getSettingHint(key: SettingKey): string | undefined {
	const definition: SettingDefinition = SETTINGS[key];
	return definition.hint;
}
