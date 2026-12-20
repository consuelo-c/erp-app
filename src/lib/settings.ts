import { z } from 'zod';
import { contactLabelsSchema } from './contact-labels';
import { normalizePhone } from './phone';

export type SettingModule =
	| 'BREB'
	| 'CASH'
	| 'COMPANY'
	| 'CONTACTS'
	| 'HELP'
	| 'ORDERS'
	| 'PAYROLL'
	| 'QUOTES'
	| 'RECEIVABLES'
	| 'TERMS';

type SettingDefinition = {
	module: SettingModule;
	label: string;
	unit: string | null;
	placeholder?: string;
	hint?: string;
	schema: z.ZodType;
};

const POSITIVE_INTEGER_MESSAGE = 'Escribe un número entero mayor que cero';
const VALIDITY_DAYS_MESSAGE = 'Escribe un número entero de 1 a 365';
const FREEZE_DAY_MESSAGE = 'Escribe un número entero de 1 a 28';

export const HELP_MAX_LENGTH = 50_000;

export const TERMS_MAX_LENGTH = 10_000;

export const BREB_QR_MAX_BYTES = 200 * 1024;

export const BREB_KEY_MAX_LENGTH = 50;

const BREB_QR_PATTERN = /^data:image\/(?:png|svg\+xml);base64,([A-Za-z0-9+/]*={0,2})$/;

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
	RECEIVABLES_FREEZE_DAY: {
		module: 'RECEIVABLES',
		label: 'Último día para cambiar una cuenta de cobro',
		unit: null,
		placeholder: '10',
		hint: 'De 1 a 28. Es el día del mes siguiente a su fecha del servicio: desde el día siguiente, la cuenta de cobro ya no se puede cambiar.',
		schema: z.coerce
			.number(FREEZE_DAY_MESSAGE)
			.int(FREEZE_DAY_MESSAGE)
			.min(1, FREEZE_DAY_MESSAGE)
			.max(28, FREEZE_DAY_MESSAGE)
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
	ORDERS_VACATION_SEASONS: {
		module: 'ORDERS',
		label: 'Temporada de vacaciones',
		unit: null,
		schema: jsonTextSchema.pipe(vacationSeasonsSchema)
	},
	CONTACTS_LABELS: {
		module: 'CONTACTS',
		label: 'Etiquetas',
		unit: null,
		schema: jsonTextSchema.pipe(contactLabelsSchema)
	},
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
	BREB_QR: {
		module: 'BREB',
		label: 'QR de Bre-B',
		unit: null,
		schema: z
			.string()
			.trim()
			.refine(
				(value) => '' === value || BREB_QR_PATTERN.test(value),
				'El QR debe ser una imagen PNG o SVG'
			)
			.refine(
				(value) =>
					'' === value || decodedBytes(value.slice(value.indexOf(',') + 1)) <= BREB_QR_MAX_BYTES,
				'El QR no puede pesar más de 200 KB'
			)
	},
	BREB_KEY: {
		module: 'BREB',
		label: 'Llave de Bre-B',
		unit: null,
		schema: z.string().trim().max(BREB_KEY_MAX_LENGTH, 'La llave no puede pasar de 50 caracteres')
	},
	CASH_NEXT_INFLOW_RECEIPT: {
		module: 'CASH',
		label: 'Próximo recibo de caja',
		unit: null,
		schema: positiveIntegerSchema
	},
	CASH_NEXT_OUTFLOW_RECEIPT: {
		module: 'CASH',
		label: 'Próximo comprobante de egreso',
		unit: null,
		schema: positiveIntegerSchema
	},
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

export function getSettingInput(key: SettingKey): 'clock' | 'number' | 'text' {
	const { unit } = SETTINGS[key];
	if ('hora' === unit) {
		return 'clock';
	}
	return null === unit ? 'text' : 'number';
}

export function getSettingHint(key: SettingKey): string | undefined {
	const definition: SettingDefinition = SETTINGS[key];
	return definition.hint;
}
