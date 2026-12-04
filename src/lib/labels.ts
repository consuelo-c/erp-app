// Enum values never reach the screen raw: every one goes through its label map.

import type { Role } from './roles';
import type { DirectionFilter, MoverFilter } from './dispatch';
import type { FeeSource } from './orders';
import type { DeductionConcept, EarningConcept } from './payroll';
import type { CashConcept, PaymentMethod } from './server/services/cash';
import type { StatementLineKind } from './server/services/cash-handovers';
import type {
	IncidentOutcome,
	IncidentStatus,
	ResponsibleParty
} from './server/services/incidents';
import type { InventoryCountStatus } from './server/services/inventory';
import type {
	DeliveryMethod,
	DeliveryPeriod,
	OrderStatus,
	ReturnMethod
} from './server/services/orders';
import type { Category } from './server/services/products';
import type { QuoteStateFilter } from './server/services/quotes';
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
	CONVERTED: 'Convertida'
};

/** The quote list's state filter: «Vigentes» by default. */
export const QUOTE_STATE_FILTER_LABELS: Record<QuoteStateFilter, string> = {
	VALID: 'Vigentes',
	EXPIRED: 'Vencidas',
	CONVERTED: 'Convertidas',
	ALL: 'Todas'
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

/** A person's envelope, line by line: the sign says whether it adds to «Tiene» or takes from it. */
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

// The methods as the client reads them on their page: whoever moves it, it comes to their door.
export const CLIENT_DELIVERY_METHOD_LABELS: Record<DeliveryMethod, string> = {
	COMPANY_DELIVERY: 'Entrega a domicilio',
	CLIENT_PICKUP: 'Recoge en la bodega',
	EXTERNAL_CARRIER: 'Entrega a domicilio'
};

export const CLIENT_RETURN_METHOD_LABELS: Record<ReturnMethod, string> = {
	COMPANY_PICKUP: 'Recogida en su evento',
	CLIENT_RETURN: 'Devuelve en la bodega',
	EXTERNAL_CARRIER: 'Recogida en su evento'
};

// «Quién transporta» on the quote, for staff.
export const TRANSPORTED_BY_LABELS: Record<TransportedBy, string> = {
	COMPANY: 'La empresa',
	CLIENT: 'El cliente'
};

// The quote's «Entrega» row, as the client reads it on the printout and their page.
export const CLIENT_TRANSPORTED_BY_LABELS: Record<TransportedBy, string> = {
	COMPANY: 'Entrega y recogida en su evento',
	CLIENT: 'Recoge y devuelve en la bodega'
};

export const DELIVERY_PERIOD_LABELS: Record<DeliveryPeriod, string> = {
	TODAY: 'Hoy',
	THIS_WEEK: 'Esta semana',
	NEXT_WEEK: 'La semana entrante',
	ALL: 'Todas'
};

// Despachos' tiles, short enough for five in a row at 360px: which way the products go, under its
// arrow, and who moves them.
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

/** Each category's symbol in `static/icons.svg`, before a product's name in the catalog. */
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

/** The settings screen's groups, in the order it shows them. */
export const SETTING_MODULE_LABELS = {
	COMPANY: 'Empresa',
	QUOTES: 'Cotizaciones',
	PAYROLL: 'Nómina'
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

/** Planilla horas' rows: the settlement's hours rows, so each figure checks against the receipt. */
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
	RECOVERABLE: 'Recuperable'
};

export const INCIDENT_STATUS_LABELS: Record<IncidentStatus, string> = {
	ACTIVE: 'Activa',
	REVERSED: 'Revertida'
};

export const INVENTORY_COUNT_STATUS_LABELS: Record<InventoryCountStatus, string> = {
	PENDING_APPROVAL: 'Pendiente',
	APPROVED: 'Aprobado',
	REJECTED: 'Rechazado',
	REVERSED: 'Revertido'
};

/** Auditoría's «Registro»: what kind of record an Event changed. */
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
	NOTE: 'Nota',
	SETTINGS: 'Configuración'
};

/** Auditoría's «Acción»; an action the code writes that has no label here shows raw. */
export const EVENT_ACTION_LABELS: Record<EventAction, string> = {
	CREATED: 'Creado',
	EDITED: 'Editado',
	STATUS_CHANGED: 'Cambio de estado',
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
