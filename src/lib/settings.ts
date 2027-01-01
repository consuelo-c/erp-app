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
	required: boolean;
};

export const HELP_MAX_LENGTH = 50_000;

export const TERMS_MAX_LENGTH = 10_000;

export const IMAGE_MAX_BYTES = 200 * 1024;

export const BREB_KEY_MAX_LENGTH = 50;

export const SETTINGS = {
	COMPANY_NAME: {
		module: 'COMPANY',
		label: 'Nombre de la empresa',
		unit: null,
		placeholder: 'Banquetes Consuelo C',
		required: true
	},
	COMPANY_ADDRESS: {
		module: 'COMPANY',
		label: 'Dirección',
		unit: null,
		placeholder: 'Calle 38a #79-18, Medellín',
		required: true
	},
	COMPANY_PHONE: {
		module: 'COMPANY',
		label: 'Teléfono',
		unit: null,
		placeholder: '604 411 44 29',
		required: true
	},
	COMPANY_WHATSAPP: {
		module: 'COMPANY',
		label: 'WhatsApp',
		unit: null,
		placeholder: '573105550142',
		required: true
	},
	QUOTES_VALIDITY_DAYS: {
		module: 'QUOTES',
		label: 'Vigencia de las cotizaciones',
		unit: 'días',
		placeholder: '30',
		hint: 'De 1 a 365. «Válida hasta» de una cotización nueva empieza en hoy más estos días.',
		required: true
	},
	RECEIVABLES_FREEZE_DAY: {
		module: 'RECEIVABLES',
		label: 'Último día para cambiar una cuenta de cobro',
		unit: null,
		placeholder: '10',
		hint: 'De 1 a 28. Es el día del mes siguiente a su fecha del servicio: desde el día siguiente, la cuenta de cobro ya no se puede cambiar.',
		required: true
	},
	RECEIVABLES_SIGNATURE: {
		module: 'RECEIVABLES',
		label: 'Firma de la cuenta de cobro',
		unit: null,
		required: false
	},
	PAYROLL_MINIMUM_WAGE: {
		module: 'PAYROLL',
		label: 'Salario mínimo mensual',
		unit: 'pesos',
		placeholder: '1750905',
		required: true
	},
	PAYROLL_TRANSPORT_ALLOWANCE: {
		module: 'PAYROLL',
		label: 'Auxilio de transporte mensual',
		unit: 'pesos',
		placeholder: '249095',
		required: true
	},
	PAYROLL_DAYS_PER_MONTH: {
		module: 'PAYROLL',
		label: 'Días por mes',
		unit: 'días',
		placeholder: '30',
		required: true
	},
	PAYROLL_HOURS_PER_MONTH: {
		module: 'PAYROLL',
		label: 'Horas por mes',
		unit: 'horas',
		placeholder: '210',
		required: true
	},
	PAYROLL_ORDINARY_HOURS_PER_DAY: {
		module: 'PAYROLL',
		label: 'Horas ordinarias por día',
		unit: 'horas',
		placeholder: '7',
		required: true
	},
	PAYROLL_NIGHT_START: {
		module: 'PAYROLL',
		label: 'Inicio de jornada nocturna',
		unit: 'hora',
		placeholder: '19:00',
		required: true
	},
	PAYROLL_NIGHT_END: {
		module: 'PAYROLL',
		label: 'Fin de jornada nocturna',
		unit: 'hora',
		placeholder: '06:00',
		required: true
	},
	PAYROLL_OVERTIME_DAY_FACTOR: {
		module: 'PAYROLL',
		label: 'Hora extra diurna',
		unit: '%',
		placeholder: '125',
		required: true
	},
	PAYROLL_OVERTIME_NIGHT_FACTOR: {
		module: 'PAYROLL',
		label: 'Hora extra nocturna',
		unit: '%',
		placeholder: '175',
		required: true
	},
	PAYROLL_HOLIDAY_SURCHARGE_FACTOR: {
		module: 'PAYROLL',
		label: 'Recargo dominical o festivo',
		unit: '%',
		placeholder: '190',
		required: true
	},
	PAYROLL_HOLIDAY_NIGHT_SURCHARGE_FACTOR: {
		module: 'PAYROLL',
		label: 'Recargo nocturno dominical o festivo',
		unit: '%',
		placeholder: '225',
		required: true
	},
	PAYROLL_HOLIDAY_OVERTIME_DAY_FACTOR: {
		module: 'PAYROLL',
		label: 'Hora extra diurna dominical o festiva',
		unit: '%',
		placeholder: '215',
		required: true
	},
	PAYROLL_HOLIDAY_OVERTIME_NIGHT_FACTOR: {
		module: 'PAYROLL',
		label: 'Hora extra nocturna dominical o festiva',
		unit: '%',
		placeholder: '265',
		required: true
	},
	PAYROLL_NIGHT_SURCHARGE_FACTOR: {
		module: 'PAYROLL',
		label: 'Recargo nocturno',
		unit: '%',
		placeholder: '35',
		required: true
	},
	PAYROLL_PENSION_RATE: {
		module: 'PAYROLL',
		label: 'Aporte a pensión del empleado',
		unit: '%',
		placeholder: '4',
		required: true
	},
	PAYROLL_HEALTH_RATE: {
		module: 'PAYROLL',
		label: 'Aporte a salud del empleado',
		unit: '%',
		placeholder: '4',
		required: true
	},
	PAYROLL_HOLIDAYS: {
		module: 'PAYROLL',
		label: 'Festivos',
		unit: null,
		required: true
	},
	ORDERS_VACATION_SEASONS: {
		module: 'ORDERS',
		label: 'Temporada de vacaciones',
		unit: null,
		required: true
	},
	CONTACTS_LABELS: {
		module: 'CONTACTS',
		label: 'Etiquetas',
		unit: null,
		required: true
	},
	HELP_FAQ: {
		module: 'HELP',
		label: 'Ayuda',
		unit: null,
		required: true
	},
	BREB_QR: {
		module: 'BREB',
		label: 'QR de Bre-B',
		unit: null,
		required: false
	},
	BREB_KEY: {
		module: 'BREB',
		label: 'Llave de Bre-B',
		unit: null,
		required: false
	},
	CASH_NEXT_INFLOW_RECEIPT: {
		module: 'CASH',
		label: 'Próximo recibo de caja',
		unit: null,
		required: true
	},
	CASH_NEXT_OUTFLOW_RECEIPT: {
		module: 'CASH',
		label: 'Próximo comprobante de egreso',
		unit: null,
		required: true
	},
	TERMS_CONDITIONS: {
		module: 'TERMS',
		label: 'Términos y condiciones',
		unit: null,
		required: false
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
