import type { Role } from './roles';
import type { DirectionFilter, MoverFilter } from './dispatch';
import type { FeeSource } from './orders';
import type { CollectConcept, OfferedMode } from './payment-offer';
import type { DeductionConcept, EarningConcept } from './payroll';
import type { CashConcept, PaymentMethod } from './server/services/cash';
import type { StatementLineKind } from './server/services/cash-handovers';
import type { IncidentOutcome, ResponsibleParty } from './incident-outcomes';
import type { IncidentStatus } from './server/services/incidents';
import type { Novedades, ProductCountStatus } from './server/services/inventory';
import type { NumberSeries } from './server/services/numbering';
import type { MoneyRow } from './server/services/order-money';
import type { DeliveryMethod, OrderStatus, ReturnMethod } from './server/services/orders';
import type { Category } from './server/services/products';
import type { EventAction, EventEntityType } from './server/services/reports';
import type { QuoteState, TransportedBy } from './quotes';
import type { Punch, TeamHours } from './server/services/timesheets';

export const ROLE_LABELS: Record<Role, string> = {
	ADMIN: 'Administrador',
	MANAGER: 'Gerente',
	SALES: 'Ventas',
	WAREHOUSE: 'Bodega',
	DRIVER: 'Conductor'
};

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
	CONFIRMED: 'Confirmado',
	PICKED: 'Separado',
	OUT_FOR_DELIVERY: 'En ruta de entrega',
	DELIVERED: 'Entregado',
	OUT_FOR_PICKUP: 'En ruta de recogida',
	COMPLETED: 'Completado',
	CANCELLED: 'Cancelado'
};

export const QUOTE_STATE_LABELS: Record<QuoteState, string> = {
	VALID: 'Vigente',
	EXPIRED: 'Vencida',
	CONVERTED: 'Convertida',
	CANCELLED: 'Cancelada'
};

export const CASH_CONCEPT_LABELS: Record<CashConcept, string> = {
	INSTALLMENT: 'Pago',
	SECURITY_DEPOSIT: 'Depósito de garantía',
	INSTALLMENT_REFUND: 'Devolución de pago',
	DEPOSIT_REFUND: 'Devolución de depósito',
	PAYROLL: 'Pago de nómina',
	CARRIER_PAYMENT: 'Pago a transportador',
	CANCELLATION_FEE: 'Cargo por cancelación',
	DAMAGE_CHARGE: 'Cobro por novedad',
	OTHER_INCOME: 'Otro ingreso',
	TRANSPORT_EXPENSE: 'Gasto de transporte',
	SUPPLIES_EXPENSE: 'Insumos',
	RENT: 'Arriendo',
	OTHER_EXPENSE: 'Otro egreso'
};

export const STATEMENT_LINE_LABELS: Record<StatementLineKind, string> = {
	ORDER_PAYMENTS: '+ Pagos de pedidos',
	DEPOSITS_RECEIVED: '+ Depósitos recibidos',
	HANDOVERS_RECEIVED: '+ Recibido de empleados',
	OTHER_INCOME: '+ Otros ingresos',
	DEPOSITS_RETURNED: '− Depósitos devueltos',
	EXPENSES: '− Gastos'
};

export const FEE_SOURCE_LABELS: Record<FeeSource, string> = {
	NEW: 'Dinero nuevo',
	INSTALLMENTS: 'Retener de los pagos',
	DEPOSIT: 'Retener del depósito'
};

export const COLLECT_CONCEPT_LABELS: Record<CollectConcept, string> = {
	INSTALLMENT: 'Saldo',
	SECURITY_DEPOSIT: 'Depósito'
};

export const PAYMENT_MODE_LABELS: Record<OfferedMode, string> = {
	INSTALLMENT: 'Pago',
	SECURITY_DEPOSIT: 'Depósito de garantía',
	RECEIVABLE: 'Pago de la cuenta de cobro',
	REFUND: 'Devolver depósito',
	CHARGE_INCIDENT: 'Cobrar novedad',
	OTHER: 'Otro concepto'
};

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
	CASH: 'Efectivo',
	TRANSFER: 'Transferencia',
	OTHER: 'Otro'
};

export const DELIVERY_METHOD_LABELS: Record<DeliveryMethod, string> = {
	COMPANY_DELIVERY: 'Entrega la empresa',
	CLIENT_PICKUP: 'Recoge el cliente',
	EXTERNAL_CARRIER: 'Transportador externo'
};

export const CLIENT_DELIVERY_METHOD_LABELS: Record<DeliveryMethod, string> = {
	COMPANY_DELIVERY: 'Entrega a domicilio',
	CLIENT_PICKUP: 'Recoge en la bodega',
	EXTERNAL_CARRIER: 'Entrega a domicilio'
};

export const CLIENT_RETURN_METHOD_LABELS: Record<ReturnMethod, string> = {
	COMPANY_PICKUP: 'Recogida en tu evento',
	CLIENT_RETURN: 'Devuelve en la bodega',
	EXTERNAL_CARRIER: 'Recogida en tu evento'
};

export const CLIENT_MONEY_ROW_LABELS: Partial<Record<MoneyRow['kind'], string>> = {
	depositAgreed: 'Depósito de garantía acordado',
	depositReceived: 'Depósito de garantía recibido'
};

export const TRANSPORTED_BY_LABELS: Record<TransportedBy, string> = {
	COMPANY: 'La empresa',
	CLIENT: 'El cliente'
};

export const CLIENT_TRANSPORTED_BY_LABELS: Record<TransportedBy, string> = {
	COMPANY: 'Entrega y recogida en tu evento',
	CLIENT: 'Recoge y devuelve en la bodega'
};

export const DIRECTION_FILTER_LABELS: Record<DirectionFilter, string> = {
	DELIVERIES: 'Entrega',
	PICKUPS: 'Recogida'
};

export const MOVER_FILTER_LABELS: Record<MoverFilter, string> = {
	COMPANY: 'Empresa',
	CARRIER: 'Transp.',
	CLIENT: 'Cliente'
};

export const RETURN_METHOD_LABELS: Record<ReturnMethod, string> = {
	COMPANY_PICKUP: 'Recoge la empresa',
	CLIENT_RETURN: 'Devuelve el cliente',
	EXTERNAL_CARRIER: 'Transportador externo'
};

export const RESPONSIBLE_PARTY_LABELS: Record<ResponsibleParty, string> = {
	UNDETERMINED: 'Por determinar',
	CLIENT: 'Cliente',
	CARRIER: 'Transportador',
	COMPANY: 'La empresa'
};

export const CATEGORY_LABELS: Record<Category, string> = {
	CHAIRS_TABLES: 'Sillas y mesas',
	LINENS: 'Manteles y ruches',
	GLASSWARE: 'Cristalería',
	CUTLERY: 'Cubiertos',
	TABLEWARE: 'Platos y vajilla',
	CHAFERS_TRAYS: 'Samovares y bandejas',
	DECOR: 'Decoración'
};

export const PRODUCT_STATUS_LABELS = {
	activos: 'Activos',
	inactivos: 'Inactivos',
	todos: 'Todos'
} as const;

export const EMPLOYEE_STATUS_LABELS = {
	activos: 'Activos',
	retirados: 'Retirados',
	todos: 'Todos'
} as const;

export const LOGIN_STATUS_LABELS = {
	activos: 'Activos',
	inactivos: 'Inactivos',
	todos: 'Todos'
} as const;

export const CATEGORY_ICONS = {
	CHAIRS_TABLES: 'chair',
	LINENS: 'tablecloth',
	GLASSWARE: 'glass',
	CUTLERY: 'cutlery',
	TABLEWARE: 'plate',
	CHAFERS_TRAYS: 'cloche',
	DECOR: 'sparkles'
} as const satisfies Record<Category, string>;

export const PUNCH_LABELS: Record<Punch, string> = {
	morningIn: 'Inicio mañana',
	morningOut: 'Finalización mañana',
	afternoonIn: 'Inicio tarde',
	afternoonOut: 'Finalización tarde'
};

export const SETTING_MODULE_LABELS = {
	COMPANY: 'Empresa',
	QUOTES: 'Cotizaciones',
	RECEIVABLES: 'Cuentas de cobro',
	PAYROLL: 'Nómina'
};

export const NUMBER_SERIES_LABELS: Record<NumberSeries, string> = {
	ORDERS: 'Pedidos',
	QUOTES: 'Cotizaciones',
	RECEIVABLES: 'Cuentas de cobro',
	INFLOW_RECEIPTS: 'Recibos de caja',
	OUTFLOW_RECEIPTS: 'Comprobantes de egreso'
};

export const EARNING_LABELS: Record<EarningConcept, string> = {
	DAYS_WORKED: 'Días laborados',
	SUNDAY_REST: 'Descanso dominical x día',
	HOLIDAY_SURCHARGE: 'Recargo festivo',
	HOLIDAY_NIGHT_SURCHARGE: 'Recargo nocturno festivo',
	HOLIDAY_OVERTIME_DAY: 'Horas extras diurnas festivas',
	HOLIDAY_OVERTIME_NIGHT: 'Horas extras nocturnas festivas',
	OVERTIME_DAY: 'Horas extras diurnas',
	OVERTIME_NIGHT: 'Horas extras nocturnas',
	NIGHT_SURCHARGE: 'Recargo nocturno',
	TRANSPORT_ALLOWANCE: 'Auxilio de transporte',
	NON_SALARY_BONUS: 'Bono no salarial'
};

export const TEAM_HOURS_LABELS: Record<TeamHours['concept'], string> = {
	REGULAR: 'Horas laborales regulares',
	NIGHT_SURCHARGE: EARNING_LABELS.NIGHT_SURCHARGE,
	HOLIDAY_SURCHARGE: EARNING_LABELS.HOLIDAY_SURCHARGE,
	HOLIDAY_NIGHT_SURCHARGE: EARNING_LABELS.HOLIDAY_NIGHT_SURCHARGE,
	OVERTIME_DAY: EARNING_LABELS.OVERTIME_DAY,
	OVERTIME_NIGHT: EARNING_LABELS.OVERTIME_NIGHT,
	HOLIDAY_OVERTIME_DAY: EARNING_LABELS.HOLIDAY_OVERTIME_DAY,
	HOLIDAY_OVERTIME_NIGHT: EARNING_LABELS.HOLIDAY_OVERTIME_NIGHT
};

export const DEDUCTION_LABELS: Record<DeductionConcept, string> = {
	PENSION: 'Aporte pensión',
	HEALTH: 'Aporte salud',
	LOANS: 'Préstamos',
	OTHER: 'Otros'
};

export const PAYROLL_STATUS_LABELS = {
	DRAFT: 'Borrador',
	PAID: 'Pagada'
};

export const INCIDENT_OUTCOME_LABELS: Record<IncidentOutcome, string> = {
	LOST: 'Perdido',
	UNRECOVERABLE: 'Inservible',
	RECOVERABLE: 'Recuperable',
	DIRTY: 'Sucio'
};

export const INCIDENT_OUTCOME_LINES: Record<IncidentOutcome, string> = {
	LOST: 'Se perdió, hay que reponerlo',
	UNRECOVERABLE: 'Se dañó y no tiene arreglo',
	RECOVERABLE: 'Se dañó pero se puede arreglar',
	DIRTY: 'Volvió sucio, se cobra el lavado'
};

export const NOVEDAD_KIND_LABELS: Record<keyof Novedades, string> = {
	lost: 'perdidas',
	unrecoverable: 'irrecuperables',
	recoverable: 'recuperables'
};

export const INCIDENT_STATUS_LABELS: Record<IncidentStatus, string> = {
	ACTIVE: 'Activa',
	REVERSED: 'Revertida'
};

export const PRODUCT_COUNT_STATUS_LABELS: Record<ProductCountStatus, string> = {
	PENDING: 'Pendiente',
	APPROVED: 'Aprobado',
	REJECTED: 'Rechazado'
};

export const EVENT_ENTITY_TYPE_LABELS: Record<EventEntityType, string> = {
	ORDER: 'Pedido',
	QUOTE: 'Cotización',
	CONTACT: 'Contacto',
	PRODUCT: 'Producto',
	USER: 'Login',
	EMPLOYEE: 'Empleado',
	TIMESHEET: 'Planilla de horas',
	PAYROLL_RUN: 'Nómina',
	CASH_MOVEMENT: 'Movimiento de caja',
	CASH_HANDOVER: 'Entrega de efectivo',
	RECEIVABLE: 'Cuenta de cobro',
	INCIDENT: 'Novedad',
	INVENTORY_COUNT: 'Conteo',
	PRODUCT_COUNT: 'Conteo',
	NOTE: 'Nota',
	SETTINGS: 'Configuración'
};

export const EVENT_ACTION_LABELS: Record<EventAction, string> = {
	CREATED: 'Creado',
	EDITED: 'Editado',
	RESCHEDULED: 'Fechas cambiadas',
	STATUS_CHANGED: 'Cambio de estado',
	STATUS_CORRECTED: 'Estado corregido',
	CANCELLED: 'Cancelado',
	CONVERTED: 'Convertido',
	PAID: 'Pagado',
	REVERSED: 'Anulado',
	CLEARED: 'Autorizado',
	INVENTORY_ADJUSTED: 'Ajuste de inventario',
	RECEIVABLE_LINKED: 'Cuenta de cobro asociada',
	DEPOSIT_RECEIVED: 'Depósito recibido',
	PASSWORD_SET: 'Contraseña asignada',
	LOGIN: 'Ingreso',
	LOGIN_FAILED: 'Ingreso fallido',
	LOGOUT: 'Salida'
};

const EVENT_VALUE_LABELS_BY_COLUMN: Record<string, Record<string, string>> = {
	roles: ROLE_LABELS,
	state: QUOTE_STATE_LABELS,
	concept: CASH_CONCEPT_LABELS,
	payment_method: PAYMENT_METHOD_LABELS,
	outcome: INCIDENT_OUTCOME_LABELS
};

const EVENT_STATUS_LABELS_BY_ENTITY: Partial<Record<EventEntityType, Record<string, string>>> = {
	ORDER: ORDER_STATUS_LABELS,
	INCIDENT: INCIDENT_STATUS_LABELS,
	PRODUCT_COUNT: PRODUCT_COUNT_STATUS_LABELS
};

export function eventValueLabel(
	entityType: string,
	column: string,
	value: string | number | null
): string {
	if (null === value) {
		return '—';
	}
	const labels =
		'status' === column
			? EVENT_STATUS_LABELS_BY_ENTITY[entityType as EventEntityType]
			: EVENT_VALUE_LABELS_BY_COLUMN[column];
	return labels?.[value] ?? String(value);
}
